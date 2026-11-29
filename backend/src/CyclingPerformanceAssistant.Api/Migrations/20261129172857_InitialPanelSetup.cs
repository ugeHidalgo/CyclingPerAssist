using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CyclingPerformanceAssistant.Api.Migrations
{
    /// <inheritdoc />
    public partial class InitialPanelSetup : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "panel_setups",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    owner_id = table.Column<string>(type: "text", nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    x_px = table.Column<int>(type: "integer", nullable: false),
                    y_px = table.Column<int>(type: "integer", nullable: false),
                    width_px = table.Column<int>(type: "integer", nullable: false),
                    height_px = table.Column<int>(type: "integer", nullable: false),
                    source_handle_id = table.Column<Guid>(type: "uuid", nullable: true),
                    source_file_name = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_panel_setups", x => x.id);
                    table.CheckConstraint("ck_panel_position", "x_px >= 0 AND y_px >= 0");
                    table.CheckConstraint("ck_panel_size", "width_px >= 200 AND height_px >= 200");
                    table.CheckConstraint("ck_panel_source", "source_handle_id IS NULL OR source_file_name IS NOT NULL");
                });

            migrationBuilder.CreateIndex(
                name: "IX_panel_setups_owner_id",
                table: "panel_setups",
                column: "owner_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "panel_setups");
        }
    }
}
