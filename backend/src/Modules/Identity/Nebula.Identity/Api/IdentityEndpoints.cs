using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Nebula.Identity.Application;
using Nebula.Identity.Domain;
using Nebula.Shared.Infrastructure;

namespace Nebula.Identity.Api;

public sealed record GoogleLoginRequest(string IdToken);
public sealed record SetStatusRequest(UserStatus Status);

internal sealed class IdentityEndpoints : IModuleEndpoints
{
    public void Map(IEndpointRouteBuilder app)
    {
        app.MapPost("/api/auth/google", async (GoogleLoginRequest req, AuthService auth, CancellationToken ct)
            => (await auth.LoginWithGoogleAsync(req.IdToken, ct)).ToHttp()).AllowAnonymous().RequireRateLimiting(RateLimits.Auth);
        app.MapPost("/api/auth/register", async (RegisterRequest req, RegistrationService s, CancellationToken ct)
            => (await s.StartAsync(req, ct)).ToHttp()).AllowAnonymous().RequireRateLimiting(RateLimits.Auth);
        app.MapPost("/api/auth/register/verify", async (VerifyRegistrationRequest req, RegistrationService s, CancellationToken ct)
            => (await s.VerifyAsync(req, ct)).ToHttp()).AllowAnonymous().RequireRateLimiting(RateLimits.Auth);
        app.MapPost("/api/auth/register/resend", async (ResendCodeRequest req, RegistrationService s, CancellationToken ct)
            => (await s.ResendAsync(req.Ticket, ct)).ToHttp()).AllowAnonymous().RequireRateLimiting(RateLimits.Auth);
        app.MapPost("/api/auth/login", async (LoginRequest req, AuthService auth, CancellationToken ct)
            => (await auth.LoginAsync(req, ct)).ToHttp()).AllowAnonymous().RequireRateLimiting(RateLimits.Auth);
        app.MapPost("/api/auth/refresh", async (RefreshRequest req, SessionService s, CancellationToken ct)
            => (await s.RefreshAsync(req.RefreshToken, ct)).ToHttp()).AllowAnonymous();
        app.MapPost("/api/auth/logout", async (RefreshRequest req, SessionService s, CancellationToken ct)
            => { await s.LogoutAsync(req.RefreshToken, ct); return Results.NoContent(); }).AllowAnonymous();
        app.MapPost("/api/auth/forgot-password", async (ForgotPasswordRequest req, PasswordResetService s, CancellationToken ct)
            => { await s.ForgotAsync(req.Email, ct); return Results.NoContent(); }).AllowAnonymous().RequireRateLimiting(RateLimits.Auth);
        app.MapPost("/api/auth/reset-password", async (ResetPasswordRequest req, PasswordResetService s, CancellationToken ct)
            => (await s.ResetAsync(req, ct)).ToHttp()).AllowAnonymous().RequireRateLimiting(RateLimits.Auth);

        var me = app.MapGroup("/api/users/me").RequireAuthorization();
        me.MapGet("", async (HttpContext c, ProfileService s, CancellationToken ct)
            => (await s.GetAsync(c.User.GetUserId(), ct)).ToHttp());
        me.MapPut("", async (UpdateProfileRequest req, HttpContext c, ProfileService s, CancellationToken ct)
            => (await s.UpdateAsync(c.User.GetUserId(), req, ct)).ToHttp());
        me.MapPut("password", async (ChangePasswordRequest req, HttpContext c, ProfileService s, CancellationToken ct)
            => (await s.ChangePasswordAsync(c.User.GetUserId(), req, ct)).ToHttp());
        me.MapPut("status", async (SetStatusRequest req, HttpContext c, ProfileService s, CancellationToken ct)
            => (await s.SetStatusAsync(c.User.GetUserId(), req.Status, ct)).ToHttp());
        me.MapPut("settings", async (UserSettingsRequest req, HttpContext c, ProfileService s, CancellationToken ct)
            => (await s.UpdateSettingsAsync(c.User.GetUserId(), req, ct)).ToHttp());

        var users = app.MapGroup("/api/users").RequireAuthorization();
        // user thường không được dò danh sách, phải biết cả tên + ID
        users.MapGet("search", async (string? q, int? take, ProfileService s, CancellationToken ct)
            => Results.Ok(await s.SearchAsync(q, take ?? 20, ct))).RequireAuthorization("Admin");
        users.MapGet("{id:guid}", async (Guid id, ProfileService s, CancellationToken ct)
            => (await s.GetPublicAsync(id, ct)).ToHttp());

        var admin = app.MapGroup("/api/admin/users").RequireAuthorization("Admin");
        admin.MapGet("", async (string? q, bool? locked, AdminService s, CancellationToken ct)
            => Results.Ok(await s.ListAsync(q, locked, ct)));
        admin.MapPost("{id:guid}/lock", async (Guid id, LockUserRequest req, HttpContext c, AdminService s, CancellationToken ct)
            => (await s.LockAsync(c.User.GetUserId(), id, req.Reason, ct)).ToHttp());
        admin.MapPost("{id:guid}/unlock", async (Guid id, HttpContext c, AdminService s, CancellationToken ct)
            => (await s.UnlockAsync(c.User.GetUserId(), id, ct)).ToHttp());
    }
}
