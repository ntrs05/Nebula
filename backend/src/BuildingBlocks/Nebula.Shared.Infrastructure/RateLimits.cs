namespace Nebula.Shared.Infrastructure;

// tên các chính sách giới hạn tần suất (Host cấu hình, module gắn vào endpoint)
public static class RateLimits
{
    public const string Auth = "auth";              // đăng nhập, đăng ký, quên mật khẩu: theo IP
    public const string FriendTag = "friend-tag";   // kết bạn bằng tên + ID: theo người dùng
}
