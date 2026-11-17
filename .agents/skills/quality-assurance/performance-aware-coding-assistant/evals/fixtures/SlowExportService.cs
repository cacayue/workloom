using System.Linq;
using System.Text;
using System.Threading.Tasks;

public sealed class SlowExportService
{
    private readonly IRemoteTemplateClient _remoteTemplateClient;

    public SlowExportService(IRemoteTemplateClient remoteTemplateClient)
    {
        _remoteTemplateClient = remoteTemplateClient;
    }

    public byte[] ExportReport(int batchCount)
    {
        var builder = new StringBuilder();

        for (var i = 0; i < batchCount; i++)
        {
            var template = _remoteTemplateClient.GetTemplateAsync(i).Result;
            var buffer = new byte[200_000];
            var content = template + string.Join(',', buffer.Select(x => x.ToString()));
            builder.Append(content);
        }

        return Encoding.UTF8.GetBytes(builder.ToString());
    }
}

public interface IRemoteTemplateClient
{
    Task<string> GetTemplateAsync(int id);
}
