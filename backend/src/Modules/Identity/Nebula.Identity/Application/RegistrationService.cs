using Nebula.Identity.Domain;
using Nebula.Shared.Contracts;
using Nebula.Shared.Kernel;

namespace Nebula.Identity.Application;

public sealed record RegisterRequest(string Email, string DisplayName, string Password, string? AvatarUrl);
public sealed record PendingRegistrationResponse(string Ticket, string Email, int ExpiresInSeconds, int ResendAfterSeconds);
public sealed record VerifyRegistrationRequest(string Ticket, string Code);
public sealed record ResendCodeRequest(string Ticket);

// đăng ký bằng mật khẩu: gửi mã OTP tới email, nhập đúng mã mới tạo tài khoản
public sealed class RegistrationService(
    IAdminPolicy admins, IRegistrationPolicy policy, IUserRepository users, IRegistrationRepository pendings, IIdentityMailer mailer,
    IPasswordHasher hasher, UserTagService tags, SessionService sessions, IIdentityUnitOfWork uow, IEventBus bus)
{
    private static readonly System.Text.RegularExpressions.Regex EmailRe = new(@"^[^\s@]+@[^\s@]+\.[^\s@]+$");
    private static readonly Error EmailTaken = Error.Conflict("Auth.EmailTaken", "Email này đã được đăng ký.");
    private static readonly Error InvalidTicket = Error.Forbidden("Auth.InvalidTicket", "Phiên đăng ký không còn, hãy đăng ký lại.");
    private static readonly Error SendFailed = new("Auth.EmailNotSent", "Không gửi được email. Hãy kiểm tra địa chỉ hoặc thử lại sau.");

    public async Task<Result<PendingRegistrationResponse>> StartAsync(RegisterRequest req, CancellationToken ct)
    {
        var email = (req.Email ?? "").Trim().ToLowerInvariant();
        var name = (req.DisplayName ?? "").Trim();
        if (!EmailRe.IsMatch(email) || email.Length > 255) return new Error("Auth.InvalidEmail", "Email không hợp lệ.");
        if (name.Length is < 2 or > 50) return new Error("Auth.InvalidName", "Tên hiển thị dài 2–50 ký tự.");
        if ((req.Password ?? "").Length is < 6 or > 100) return new Error("Auth.WeakPassword", "Mật khẩu dài 6–100 ký tự.");
        if (admins.IsAdminEmail(email))
            return Error.Forbidden("Auth.ReservedEmail", "Email này dành cho quản trị viên. Hãy đăng nhập bằng Google.");
        if (!policy.IsAllowedEmail(email)) return new Error("Auth.EmailDomain", $"Hãy dùng địa chỉ email {policy.AllowedDomainsText}.");
        if (await users.GetByEmailAsync(email, ct) is not null) return EmailTaken;
        if (!mailer.IsAvailable) return new Error("Auth.EmailNotConfigured", "Máy chủ chưa cấu hình gửi email nên chưa đăng ký được.");

        var now = DateTime.UtcNow;
        // chống spam hộp thư người khác
        if (await pendings.GetLatestByEmailAsync(email, ct) is { } last && last.WaitBeforeResend(now) > TimeSpan.Zero)
            return TooSoon(last, now);

        var (pending, ticket, code) = PendingRegistration.Start(email, name, req.AvatarUrl, hasher.Hash(req.Password!), now);
        await pendings.RemoveExpiredAsync(email, now, ct);
        await pendings.AddAsync(pending, ct);
        await uow.SaveChangesAsync(ct);

        if (!await mailer.SendVerificationCodeAsync(email, name, code, ct))
        {
            pendings.Remove(pending);
            await uow.SaveChangesAsync(ct);
            return SendFailed;
        }
        return Result.Success(new PendingRegistrationResponse(ticket, email,
            (int)PendingRegistration.CodeLifetime.TotalSeconds, (int)PendingRegistration.ResendCooldown.TotalSeconds));
    }

    public async Task<Result> ResendAsync(string? ticket, CancellationToken ct)
    {
        var pending = await pendings.GetByTicketAsync(UserToken.Hash(ticket ?? ""), ct);
        if (pending is null) return Result.Failure(InvalidTicket);
        var now = DateTime.UtcNow;
        if (pending.WaitBeforeResend(now) > TimeSpan.Zero) return Result.Failure(TooSoon(pending, now));
        var code = pending.NewCode(now);
        await uow.SaveChangesAsync(ct);
        return await mailer.SendVerificationCodeAsync(pending.Email, pending.DisplayName, code, ct)
            ? Result.Success()
            : Result.Failure(SendFailed);
    }

    public async Task<Result<LoginResponse>> VerifyAsync(VerifyRegistrationRequest req, CancellationToken ct)
    {
        var pending = await pendings.GetByTicketAsync(UserToken.Hash(req.Ticket ?? ""), ct);
        if (pending is null) return InvalidTicket;

        var confirmed = pending.Confirm(req.Code, DateTime.UtcNow);
        if (confirmed.IsFailure)
        {
            await uow.SaveChangesAsync(ct);   // lưu số lần nhập sai
            return confirmed.Error;
        }
        // trong lúc chờ, email có thể đã được dùng (vd đăng nhập Google)
        if (await users.GetByEmailAsync(pending.Email, ct) is not null) return EmailTaken;

        var user = User.RegisterWithPassword(pending.Email, pending.DisplayName, pending.AvatarUrl, pending.PasswordHash, SystemRole.Member);
        user.ConfirmEmail();   // nhập đúng mã = đúng chủ email
        await tags.AssignAsync(user, ct);
        await users.AddAsync(user, ct);
        await pendings.RemoveAllAsync(pending.Email, ct);
        await uow.SaveChangesAsync(ct);
        await bus.PublishAsync(new UserRegistered(user.Id, user.Email, user.DisplayName), ct);
        return Result.Success(await sessions.IssueAsync(user, ct));
    }

    private static Error TooSoon(PendingRegistration pending, DateTime now)
        => Error.Conflict("Auth.CodeTooSoon", $"Vừa gửi mã rồi, hãy đợi {Math.Ceiling(pending.WaitBeforeResend(now).TotalSeconds)} giây.");
}
