using Streak.Modules.Identity;
using Streak.Modules.Persistence;
using Streak.Modules.Platform;
using Streak.Modules.Reminders;
using Streak.Modules.Sync;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.UseUrls(builder.Configuration["Urls"] ?? "http://0.0.0.0:8080");

builder.Services.AddPlatform();
builder.Services.AddPersistence(builder.Configuration);
builder.Services.AddIdentityModule(builder.Configuration, builder.Environment);
builder.Services.AddSyncModule(builder.Configuration);
builder.Services.AddRemindersModule(builder.Configuration);

var app = builder.Build();

await app.MigratePersistenceAsync();

app.UseCors(AuthConstants.CorsPolicyName);
app.UseAuthentication();
app.UseAuthorization();
app.MapPlatform();
app.MapIdentityModule();
app.MapSyncModule();
app.MapRemindersModule();

app.Run();

public partial class Program;