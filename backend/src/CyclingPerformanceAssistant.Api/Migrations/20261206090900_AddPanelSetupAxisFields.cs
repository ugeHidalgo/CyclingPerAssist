using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CyclingPerformanceAssistant.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddPanelSetupAxisFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "horizontal_data_field",
                table: "panel_setups",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "vertical_data_field",
                table: "panel_setups",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "horizontal_data_field",
                table: "panel_setups");

            migrationBuilder.DropColumn(
                name: "vertical_data_field",
                table: "panel_setups");
        }
    }
}
