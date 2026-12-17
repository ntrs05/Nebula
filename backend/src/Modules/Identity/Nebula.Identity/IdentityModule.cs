using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Nebula.Identity.Api;
using Nebula.Identity.Application;
using Nebula.Identity.Infrastructure;
using Nebula.Shared.Contracts;
using Nebula.Shared.Infrastructure;

namespace Nebula.Identity;

public static class IdentityModule
{
    public static IServiceCollection AddIdentityModule(this IServiceCollection services, IConfiguration cfg)
    {
        services.AddModuleDbContext<IdentityDbContext>(cfg, "identity");
        services.AddScoped<IIdentityUnitOfWork>(sp => sp.GetRequiredService<IdentityDbContext>());
        services.AddMemoryCache();

        services.AddScoped<IUserRepository, EfUserRepository>();
        services.AddScoped<IUserTokenRepository, EfUserTokenRepository>();
        services.AddSingleton<IIdentityMailer, SmtpIdentityMailer>();
        services.AddSingleton<IRegistrationPolicy, ConfigRegistrationPolicy>();
        services.AddScoped<IRegistrationRepository, EfRegistrationRepository>();
        services.AddScoped<RegistrationService>();
        services.AddScoped<SessionService>();
        services.AddScoped<PasswordResetService>();
        services.AddScoped<AdminSeeder>();
        services.AddSingleton<ITokenService, JwtTokenService>();
        services.AddSingleton<IPasswordHasher, Pbkdf2PasswordHasher>();
        services.AddSingleton<IGoogleTokenValidator, GoogleTokenValidator>();
        services.AddSingleton<IAdminPolicy, ConfigAdminPolicy>();
        services.AddScoped<IIdentityApi, IdentityApi>();

        services.AddScoped<UserTagService>();
        services.AddScoped<AuthService>();
        services.AddScoped<ProfileService>();
        services.AddScoped<AdminService>();

        services.AddEventHandler<UserConnected, UserConnectedHandler>();
        services.AddEventHandler<UserDisconnected, UserDisconnectedHandler>();
        return services;
    }

    public static IModuleEndpoints Endpoints() => new IdentityEndpoints();

    public static Task MigrateIdentityAsync(this IServiceProvider sp) => sp.MigrateAsync<IdentityDbContext>();

    public static async Task SeedAdminsAsync(this IServiceProvider sp, string? password)
    {
        using var scope = sp.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AdminSeeder>().SeedAsync(password, CancellationToken.None);
    }
}
