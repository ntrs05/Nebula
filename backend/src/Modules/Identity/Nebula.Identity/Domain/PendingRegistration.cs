using System.Security.Cryptography;
using Nebula.Shared.Kernel;

namespace Nebula.Identity.Domain;

// đăng ký bằng mật khẩu đang chờ nhập mã OTP: chưa có tài khoản nào được tạo
public sealed class PendingRegistration : Entity
{
    public const int CodeLength = 6;
    public const int MaxAttempts = 5;
    public static readonly TimeSpan CodeLifetime = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan ResendCooldown = TimeSpan.FromSeconds(60);

    private PendingRegistration() { }
    public string TicketHash { get; private set; } = "";    // vé giao cho đúng trình duyệt đã đăng ký
    public string Email { get; private set; } = "";
    public string DisplayName { get; private set; } = "";
    public string? AvatarUrl { get; private set; }
    public string PasswordHash { get; private set; } = "";
    public string CodeHash { get; private set; } = "";
    public DateTime SentAt { get; private set; }
    public DateTime ExpiresAt { get; private set; }
    public int Attempts { get; private set; }

    public static (PendingRegistration Pending, string Ticket, string Code) Start(
        string email, string displayName, string? avatarUrl, string passwordHash, DateTime now)
    {
        var ticket = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var pending = new PendingRegistration
        {
            TicketHash = UserToken.Hash(ticket), Email = email, DisplayName = displayName,
            AvatarUrl = avatarUrl, PasswordHash = passwordHash
        };
        return (pending, ticket, pending.NewCode(now));
    }

    public TimeSpan WaitBeforeResend(DateTime now) => SentAt + ResendCooldown - now;

    public string NewCode(DateTime now)
    {
        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        CodeHash = UserToken.Hash(code);
        SentAt = now;
        ExpiresAt = now + CodeLifetime;
        Attempts = 0;
        return code;
    }

    // sai thì tính một lượt; hết lượt phải xin mã mới
    public Result Confirm(string? code, DateTime now)
    {
        if (now >= ExpiresAt) return Result.Failure(new Error("Auth.CodeExpired", "Mã đã hết hạn, hãy bấm gửi lại mã."));
        if (Attempts >= MaxAttempts) return Result.Failure(new Error("Auth.TooManyAttempts", "Bạn nhập sai quá nhiều lần, hãy bấm gửi lại mã."));
        if (UserToken.Hash((code ?? "").Trim()) == CodeHash) return Result.Success();
        Attempts++;
        return Result.Failure(new Error("Auth.WrongCode", "Mã xác minh không đúng."));
    }
}
