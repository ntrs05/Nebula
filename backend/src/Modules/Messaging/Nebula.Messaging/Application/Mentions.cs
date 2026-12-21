using System.Text.RegularExpressions;

namespace Nebula.Messaging.Application;

// lời nhắc tên được lưu trong nội dung dạng <@guid>
public static partial class Mentions
{
    [GeneratedRegex(@"<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>")]
    private static partial Regex Pattern();

    public static IReadOnlyList<Guid> Parse(string? content)
        => Pattern().Matches(content ?? "").Select(m => Guid.Parse(m.Groups[1].Value)).Distinct().ToList();

    // thay <@guid> bằng @Tên (cho đoạn trích và bản tóm tắt)
    public static string ToText(string content, Func<Guid, string?> nameOf)
        => Pattern().Replace(content, m => "@" + (nameOf(Guid.Parse(m.Groups[1].Value)) ?? "người-dùng"));
}
