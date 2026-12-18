using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;
using Nebula.Friends;
using Nebula.Ai;
using Nebula.Audit;
using Nebula.Identity;
using Nebula.Media;
using Nebula.Messaging;
using Nebula.Notifications;
using Nebula.Organization;
using Nebula.Shared.Contracts;
using Nebula.Shared.Infrastructure;

// .env
DotEnv.Load();
var builder = WebApplication.CreateBuilder(args);
var cfg = builder.Configuration;

// docker: mysql:3306, dotnet run: localhost + MYSQL_HOST_PORT
cfg["ConnectionStrings:Default"] =
    $"Server={DotEnv.Get("DB_HOST", "localhost")};Port={DotEnv.Get("DB_PORT", DotEnv.Get("MYSQL_HOST_PORT", "3306"))};" +
    $"Database={DotEnv.Get("MYSQL_DATABASE")};User={DotEnv.Get("MYSQL_USER")};Password={DotEnv.Get("MYSQL_PASSWORD")};";
cfg["Jwt:Key"] = DotEnv.Get("JWT_KEY");
cfg["Google:ClientId"] = DotEnv.Get("GOOGLE_CLIENT_ID");
cfg["AdminEmails"] = DotEnv.Get("ADMIN_EMAILS");
cfg["Gemini:ApiKey"] = DotEnv.Get("GEMINI_API_KEY");
cfg["Gemini:Model"] = DotEnv.Get("GEMINI_MODEL");
cfg["Livekit:Url"] = DotEnv.Get("LIVEKIT_URL");   // địa chỉ livekit phía trình duyệt
cfg["Livekit:ApiKey"] = DotEnv.Get("LIVEKIT_API_KEY");
cfg["Livekit:ApiSecret"] = DotEnv.Get("LIVEKIT_API_SECRET");
cfg["Storage:Path"] = DotEnv.Get("STORAGE_PATH", "uploads");
cfg["App:Url"] = DotEnv.Get("APP_URL");                     // địa chỉ frontend, dùng trong thư đặt lại mật khẩu
cfg["Smtp:Host"] = DotEnv.Get("SMTP_HOST");
cfg["Smtp:Port"] = DotEnv.Get("SMTP_PORT");
cfg["Smtp:User"] = DotEnv.Get("SMTP_USER");
cfg["Smtp:Password"] = DotEnv.Get("SMTP_PASSWORD");
cfg["Smtp:From"] = DotEnv.Get("SMTP_FROM");
cfg["Smtp:Ssl"] = DotEnv.Get("SMTP_SSL");
cfg["Register:EmailDomains"] = DotEnv.Get("REGISTER_EMAIL_DOMAINS");

builder.Services.AddEventBus();
// enum dạng chữ thay vì số
builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    o.SerializerOptions.Converters.Add(new UtcDateTimeConverter());
});
builder.Services.AddSignalR().AddJsonProtocol(o =>
{
    o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    o.PayloadSerializerOptions.Converters.Add(new UtcDateTimeConverter());
});
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<BadRequestExceptionHandler>();   // JSON sai → 400
builder.Services.AddOpenApi();

// modules
builder.Services
    .AddIdentityModule(cfg)
    .AddOrganizationModule(cfg)
    .AddMediaModule(cfg)
    .AddFriendsModule(cfg)
    .AddMessagingModule(cfg)
    .AddNotificationsModule(cfg)
    .AddAuditModule(cfg)
    .AddAiModule(cfg);

// jwt
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = cfg["Jwt:Issuer"],
        ValidateAudience = true, ValidAudience = cfg["Jwt:Audience"],
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(cfg["Jwt:Key"]!)),
        NameClaimType = "sub", RoleClaimType = "role"
    };
    o.Events = new JwtBearerEvents
    {
        // websocket không gửi được header nên lấy token từ query
        OnMessageReceived = ctx =>
        {
            var token = ctx.Request.Query["access_token"];
            if (!string.IsNullOrEmpty(token) && ctx.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                ctx.Token = token;
            return Task.CompletedTask;
        },
        // token còn hạn nhưng bị khóa hoặc bị thu hồi vẫn chặn
        OnTokenValidated = async ctx =>
        {
            var id = Guid.Parse(ctx.Principal!.FindFirst("sub")!.Value);
            var stamp = int.TryParse(ctx.Principal.FindFirst("sv")?.Value, out var sv) ? sv : 0;
            var identity = ctx.HttpContext.RequestServices.GetRequiredService<IIdentityApi>();
            if (!await identity.IsSessionValidAsync(id, stamp, ctx.HttpContext.RequestAborted))
                ctx.Fail("Phiên không còn hiệu lực.");
        }
    };
});
builder.Services.AddAuthorization(o =>
{
    o.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();
    o.AddPolicy("Admin", p => p.RequireRole("Admin"));
});
// CORS_ORIGINS (cách nhau bằng dấu phẩy) thay cho danh sách mặc định khi deploy
var origins = DotEnv.Get("CORS_ORIGINS").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
if (origins.Length == 0) origins = cfg.GetSection("Cors:Origins").Get<string[]>() ?? [];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod().AllowCredentials()));

// giới hạn tần suất (chống dò mật khẩu / dò ID bạn bè)
var authPerMinute = int.TryParse(DotEnv.Get("RATE_LIMIT_AUTH"), out var a) && a > 0 ? a : 30;
var tagPerMinute = int.TryParse(DotEnv.Get("RATE_LIMIT_FRIEND_TAG"), out var f) && f > 0 ? f : 10;
static RateLimitPartition<string> PerMinute(string key, int limit)
    => RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions { PermitLimit = limit, Window = TimeSpan.FromMinutes(1) });
builder.Services.AddRateLimiter(o =>
{
    o.AddPolicy(RateLimits.Auth, ctx => PerMinute(ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown", authPerMinute));
    o.AddPolicy(RateLimits.FriendTag, ctx => PerMinute(ctx.User.FindFirst("sub")?.Value ?? "anonymous", tagPerMinute));
    o.OnRejected = async (ctx, ct) =>
    {
        ctx.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        await ctx.HttpContext.Response.WriteAsJsonAsync(
            new { title = "RateLimit.Exceeded", detail = "Bạn thao tác quá nhanh, hãy thử lại sau một phút.", status = 429 }, ct);
    };
});

var app = builder.Build();

app.UseExceptionHandler();
// chạy sau reverse proxy thì bật TRUST_PROXY=true để giới hạn theo đúng IP người dùng
if (DotEnv.Get("TRUST_PROXY") == "true")
{
    var forwarded = new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto };
    forwarded.KnownIPNetworks.Clear();
    forwarded.KnownProxies.Clear();
    app.UseForwardedHeaders(forwarded);
}
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

// routes
IdentityModule.Endpoints().Map(app);
OrganizationModule.Endpoints().Map(app);
MediaModule.Endpoints().Map(app);
FriendsModule.Endpoints().Map(app);
MessagingModule.Endpoints().Map(app);
NotificationsModule.Endpoints().Map(app);
AuditModule.Endpoints().Map(app);
AiModule.Endpoints().Map(app);
app.MapGet("/health", () => Results.Ok(new { status = "ok" })).AllowAnonymous();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
}

// migrate khi khởi động: luôn làm ở Development, Production thì bật RUN_MIGRATIONS=true
if (app.Environment.IsDevelopment() || DotEnv.Get("RUN_MIGRATIONS") == "true")
{
    await app.Services.MigrateIdentityAsync();
    await app.Services.MigrateOrganizationAsync();
    await app.Services.MigrateMediaAsync();
    await app.Services.MigrateFriendsAsync();
    await app.Services.MigrateMessagingAsync();
    await app.Services.MigrateNotificationsAsync();
    await app.Services.MigrateAuditAsync();
}

await app.Services.SeedAdminsAsync(DotEnv.Get("ADMIN_PASSWORD"));

app.Run();
