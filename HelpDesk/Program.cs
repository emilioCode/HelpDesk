using HelpDesk;
using HelpDesk.Settings;
using Microsoft.AspNetCore.Builder;
using System;

// The host is built with the current model (WebApplication). The configuration of the services and the order of the middlewares are
// still those of the Startup class, untouched, so the application answers exactly as it did with the previous host (WebHost).
var builder = WebApplication.CreateBuilder(args);

// Before anything reads a setting: a missing or wrong one stops the start, with every problem named at once. It ends with an exit code
// and not with an exception: in a container, where the application is process 1, an unhandled exception can leave it spinning.
var problems = StartupSettings.Problems(builder.Configuration);
if (problems.Count > 0)
{
    Console.Error.WriteLine(StartupSettings.Report(problems));
    return 1;
}

var startup = new Startup(builder.Configuration);
startup.ConfigureServices(builder.Services);

var app = builder.Build();
startup.Configure(app, app.Environment);

app.Run();
return 0;

// The integration tests start the application through this type.
public partial class Program
{
}
