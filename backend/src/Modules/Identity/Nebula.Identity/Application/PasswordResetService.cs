using Nebula.Identity.Domain;
using Nebula.Shared.Contracts;
using Nebula.Shared.Kernel;

namespace Nebula.Identity.Application;

public sealed record ForgotPasswordRequest(string Email);
public sealed record ResetPasswordRequest(string Token, string NewPassword);

public sealed class PasswordResetService(
    IUserRepository users, IUserTokenRepository tokens, IPasswordHasher hasher, IIdentityMailer mailer,
    IIdentityUnitOfWork uow, IEventBus bus, Microsoft.Extensions.Caching.Memory.IMemoryCache cache)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);

    // luôn "thành công" để không lộ email nào đã đăng ký
    public async Task ForgotAsync(string? email, CancellationToken ct)
    {
        var user = await users.GetByEmailAsync((email ?? "").Trim().ToLowerInvariant(), ct);
        if (user is null || user.IsLocked) return;
        await tokens.RevokeAllAsync(user.Id, TokenPurpose.PasswordReset, ct);
        var (token, raw) = UserToken.Issue(user.Id, TokenPurpose.PasswordReset, Lifetime);
        await tokens.AddAsync(token, ct);
        await uow.SaveChangesAsync(ct);
        mailer.SendPasswordReset(user.Email, user.DisplayName, raw);
    }

    public async Task<Result> ResetAsync(ResetPasswordRequest req, CancellationToken ct)
    {
        var invalid = Error.Forbidden("Auth.InvalidResetToken", "Liên kết đặt lại mật khẩu không đúng hoặc đã hết hạn.");
        if ((req.NewPassword ?? "").Length is < 6 or > 100) return Result.Failure(new Error("Auth.WeakPassword", "Mật khẩu dài 6–100 ký tự."));

        var token = await tokens.FindAsync(UserToken.Hash(req.Token ?? ""), TokenPurpose.PasswordReset, ct);
        if (token is null || !token.IsUsable(DateTime.UtcNow)) return Result.Failure(invalid);
        var user = await users.GetByIdAsync(token.UserId, ct);
        if (user is null || user.IsLocked) return Result.Failure(invalid);

        token.MarkUsed();
        user.SetPasswordHash(hasher.Hash(req.NewPassword!));
        user.ConfirmEmail();        // mở được thư = đúng chủ email
        user.RevokeSessions();
        await tokens.RevokeAllAsync(user.Id, TokenPurpose.Refresh, ct);
        await uow.SaveChangesAsync(ct);
        cache.Remove($"user:{user.Id}");
        await bus.PublishAsync(new SessionsRevoked(user.Id), ct);
        return Result.Success();
    }
}
