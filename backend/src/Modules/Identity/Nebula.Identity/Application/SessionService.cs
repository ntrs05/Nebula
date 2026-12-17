using Nebula.Identity.Domain;
using Nebula.Shared.Contracts;
using Nebula.Shared.Kernel;

namespace Nebula.Identity.Application;

public sealed record RefreshRequest(string RefreshToken);

// cấp / xoay vòng / thu hồi phiên đăng nhập
public sealed class SessionService(IUserRepository users, IUserTokenRepository tokens, ITokenService jwt, IIdentityUnitOfWork uow)
{
    public static readonly TimeSpan RefreshLifetime = TimeSpan.FromDays(14);
    private static readonly Error Expired = Error.Forbidden("Auth.SessionExpired", "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");

    public async Task<LoginResponse> IssueAsync(User user, CancellationToken ct)
    {
        var (token, raw) = UserToken.Issue(user.Id, TokenPurpose.Refresh, RefreshLifetime);
        await tokens.AddAsync(token, ct);
        await uow.SaveChangesAsync(ct);
        return new LoginResponse(jwt.CreateAccessToken(user), UserDto.From(user), raw);
    }

    // mỗi refresh token chỉ dùng được một lần
    public async Task<Result<LoginResponse>> RefreshAsync(string? refreshToken, CancellationToken ct)
    {
        var token = await tokens.FindAsync(UserToken.Hash(refreshToken ?? ""), TokenPurpose.Refresh, ct);
        if (token is null || !token.IsUsable(DateTime.UtcNow)) return Expired;
        var user = await users.GetByIdAsync(token.UserId, ct);
        if (user is null || user.IsLocked) return Expired;
        token.MarkUsed();
        return Result.Success(await IssueAsync(user, ct));
    }

    public async Task LogoutAsync(string? refreshToken, CancellationToken ct)
    {
        var token = await tokens.FindAsync(UserToken.Hash(refreshToken ?? ""), TokenPurpose.Refresh, ct);
        if (token is null) return;
        token.MarkUsed();
        await uow.SaveChangesAsync(ct);
    }
}
