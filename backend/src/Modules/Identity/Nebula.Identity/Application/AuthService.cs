using Nebula.Identity.Domain;
using Nebula.Shared.Contracts;
using Nebula.Shared.Kernel;

namespace Nebula.Identity.Application;

public sealed record LoginResponse(string AccessToken, UserDto User, string RefreshToken);

public sealed record UserDto(
    Guid Id, string Email, string DisplayName, string? AvatarUrl, string? CoverUrl, string? Bio, string? Phone,
    string SystemRole, string Status, DateTime? LastSeenAt, bool IsLocked, string? LockedReason, bool TypingIndicatorEnabled, DateTime CreatedAt,
    string Username = "", bool HasPassword = false, string UserCode = "", string PreferredStatus = "Online")
{
    public static UserDto From(User u) => new(u.Id, u.Email, u.DisplayName, u.AvatarUrl, u.CoverUrl, u.Bio, u.Phone,
        u.SystemRole.ToString(), u.Status.ToString(), u.LastSeenAt, u.IsLocked, u.LockedReason, u.Settings.TypingIndicatorEnabled, u.CreatedAt,
        u.Username, u.HasPassword, u.UserCode, u.PreferredStatus.ToString());
}

public sealed record RegisterRequest(string Email, string DisplayName, string Password, string? AvatarUrl);
public sealed record LoginRequest(string Email, string Password);

public sealed record PublicUserDto(Guid Id, string DisplayName, string? AvatarUrl, string? CoverUrl, string? Bio, string Status, DateTime? LastSeenAt, string Username = "")
{
    public static PublicUserDto From(User u) => new(u.Id, u.DisplayName, u.AvatarUrl, u.CoverUrl, u.Bio, u.Status.ToString(), u.LastSeenAt, u.Username);
}

public sealed class AuthService(
    IGoogleTokenValidator google, IAdminPolicy admins, IUserRepository users, IUserTokenRepository userTokens, SessionService sessions,
    IPasswordHasher hasher, UserTagService tags, IIdentityUnitOfWork uow, IEventBus bus,
    Microsoft.Extensions.Caching.Memory.IMemoryCache cache)
{
    private static readonly System.Text.RegularExpressions.Regex EmailRe = new(@"^[^\s@]+@[^\s@]+\.[^\s@]+$");

    public async Task<Result<LoginResponse>> RegisterAsync(RegisterRequest req, CancellationToken ct)
    {
        var email = (req.Email ?? "").Trim().ToLowerInvariant();
        var name = (req.DisplayName ?? "").Trim();
        if (!EmailRe.IsMatch(email) || email.Length > 255) return new Error("Auth.InvalidEmail", "Email không hợp lệ.");
        if (name.Length is < 2 or > 50) return new Error("Auth.InvalidName", "Tên hiển thị dài 2–50 ký tự.");
        if ((req.Password ?? "").Length is < 6 or > 100) return new Error("Auth.WeakPassword", "Mật khẩu dài 6–100 ký tự.");
        // đăng ký bằng mật khẩu không xác minh email, nên không bao giờ cấp quyền admin ở đây
        if (admins.IsAdminEmail(email))
            return Error.Forbidden("Auth.ReservedEmail", "Email này dành cho quản trị viên. Hãy đăng nhập bằng Google.");
        if (await users.GetByEmailAsync(email, ct) is not null) return Error.Conflict("Auth.EmailTaken", "Email này đã được đăng ký.");

        var user = User.RegisterWithPassword(email, name, req.AvatarUrl, hasher.Hash(req.Password!), SystemRole.Member);
        await tags.AssignAsync(user, ct);
        await users.AddAsync(user, ct);
        await uow.SaveChangesAsync(ct);
        await bus.PublishAsync(new UserRegistered(user.Id, user.Email, user.DisplayName), ct);
        return Result.Success(await sessions.IssueAsync(user, ct));
    }

    public async Task<Result<LoginResponse>> LoginAsync(LoginRequest req, CancellationToken ct)
    {
        var invalid = Error.Forbidden("Auth.InvalidCredentials", "Email hoặc mật khẩu không đúng.");
        var user = await users.GetByEmailAsync((req.Email ?? "").Trim().ToLowerInvariant(), ct);
        if (user?.PasswordHash is null || !hasher.Verify(req.Password ?? "", user.PasswordHash)) return invalid;
        if (user.IsLocked) return Error.Forbidden("Auth.Locked", $"Tài khoản đã bị khóa: {user.LockedReason}");

        if (await tags.EnsureAsync(user, ct)) await uow.SaveChangesAsync(ct);   // cấp ID cho tk cũ
        return Result.Success(await sessions.IssueAsync(user, ct));
    }

    public async Task<Result<LoginResponse>> LoginWithGoogleAsync(string idToken, CancellationToken ct)
    {
        var identity = await google.ValidateAsync(idToken, ct);
        if (identity is null)
            return Error.Forbidden("Auth.InvalidToken", "Google token không hợp lệ.");

        var isAdmin = admins.IsAdminEmail(identity.Email);
        var user = await users.GetByEmailAsync(identity.Email, ct);
        if (user is null)
        {
            user = User.Register(identity.Email, identity.Subject, identity.Name, identity.Picture, isAdmin ? SystemRole.Admin : SystemRole.Member);
            await tags.AssignAsync(user, ct);
            await users.AddAsync(user, ct);
            await uow.SaveChangesAsync(ct);
            await bus.PublishAsync(new UserRegistered(user.Id, user.Email, user.DisplayName), ct);
        }
        else
        {
            var takeover = user.LinkGoogle(identity.Subject);
            if (takeover) await userTokens.RevokeAllAsync(user.Id, TokenPurpose.Refresh, ct);
            // email thêm vào ADMIN_EMAILS sau khi đăng ký thì lần login sau lên admin
            if (isAdmin && !user.IsAdmin) user.PromoteToAdmin();
            await uow.SaveChangesAsync(ct);
            if (takeover)
            {
                cache.Remove($"user:{user.Id}");
                await bus.PublishAsync(new SessionsRevoked(user.Id), ct);
            }
        }

        if (user.IsLocked)
            return Error.Forbidden("Auth.Locked", $"Tài khoản đã bị khóa: {user.LockedReason}");

        if (await tags.EnsureAsync(user, ct)) await uow.SaveChangesAsync(ct);   // cấp ID cho tk cũ
        return Result.Success(await sessions.IssueAsync(user, ct));
    }
}
