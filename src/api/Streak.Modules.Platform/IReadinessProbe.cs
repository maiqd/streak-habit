namespace Streak.Modules.Platform;

public interface IReadinessProbe
{
    Task<bool> IsReadyAsync(CancellationToken cancellationToken = default);
}