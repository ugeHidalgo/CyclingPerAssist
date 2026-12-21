using System.Text.Json;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CyclingPerformanceAssistant.Api.Middleware;

public sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> logger, IProblemDetailsService problems) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        var status = exception switch
        {
            JsonException or BadHttpRequestException => StatusCodes.Status400BadRequest,
            NpgsqlException or InvalidOperationException { InnerException: NpgsqlException }
                or DbUpdateException { InnerException: NpgsqlException } =>
                StatusCodes.Status503ServiceUnavailable,
            _ => StatusCodes.Status500InternalServerError
        };
        logger.LogError("API operation failed ({ErrorType}, HTTP {Status}).", exception.GetType().Name, status);
        context.Response.StatusCode = status;
        await problems.WriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            ProblemDetails = new()
            {
                Status = status,
                Title = status switch
                {
                    400 => "Invalid panel setup metadata",
                    503 => "Setup store unavailable",
                    _ => "The operation could not be completed"
                },
                Detail = status == 400
                    ? "Send only valid panel setup metadata."
                    : "The operation's outcome could not be confirmed. Retry the same operation.",
                Instance = context.Request.Path
            }
        });
        return true;
    }
}
