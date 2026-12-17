using System.Security.Cryptography;
using System.Text;
using Nebula.Shared.Kernel;

namespace Nebula.Identity.Domain;

public enum TokenPurpose { Refresh, PasswordReset }

// token bí mật dùng một lần (refresh token / đặt lại mật khẩu). DB chỉ lưu mã băm.
public sealed class UserToken : Entity
{
    private UserToken() { }
    public Guid UserId { get; private set; }
    public TokenPurpose Purpose { get; private set; }
    public string TokenHash { get; private set; } = "";
    public DateTime ExpiresAt { get; private set; }
    public DateTime? UsedAt { get; private set; }

    public bool IsUsable(DateTime now) => UsedAt is null && now < ExpiresAt;

    public static string Hash(string raw) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw)));

    // trả về cả chuỗi gốc (đưa cho người dùng, không lưu)
    public static (UserToken Token, string Raw) Issue(Guid userId, TokenPurpose purpose, TimeSpan lifetime)
    {
        var raw = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        return (new UserToken { UserId = userId, Purpose = purpose, TokenHash = Hash(raw), ExpiresAt = DateTime.UtcNow + lifetime }, raw);
    }

    public void MarkUsed() => UsedAt ??= DateTime.UtcNow;
}
