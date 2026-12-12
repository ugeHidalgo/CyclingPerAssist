using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CyclingPerformanceAssistant.Api.Migrations
{
    /// <inheritdoc />
    public partial class MultiplePanelWorkspace : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_panel_setups_owner_id",
                table: "panel_setups");

            migrationBuilder.AddColumn<Guid>(
                name: "revision",
                table: "panel_setups",
                type: "uuid",
                nullable: true);

            migrationBuilder.Sql("UPDATE panel_setups SET revision = gen_random_uuid()");

            migrationBuilder.AlterColumn<Guid>(
                name: "revision",
                table: "panel_setups",
                type: "uuid",
                nullable: false,
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.CreateTable(
                name: "mutation_receipts",
                columns: table => new
                {
                    operation_id = table.Column<Guid>(type: "uuid", nullable: false),
                    panel_id = table.Column<Guid>(type: "uuid", nullable: false),
                    method = table.Column<string>(type: "text", nullable: false),
                    request_fingerprint = table.Column<string>(type: "text", nullable: false),
                    status_code = table.Column<int>(type: "integer", nullable: false),
                    result_revision = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_mutation_receipts", x => x.operation_id);
                });

            migrationBuilder.CreateTable(
                name: "panel_tombstones",
                columns: table => new
                {
                    panel_id = table.Column<Guid>(type: "uuid", nullable: false),
                    owner_id = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_panel_tombstones", x => x.panel_id);
                });

            migrationBuilder.CreateTable(
                name: "workspace_initializations",
                columns: table => new
                {
                    owner_id = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_workspace_initializations", x => x.owner_id);
                });

            migrationBuilder.Sql(
                "INSERT INTO workspace_initializations (owner_id) SELECT DISTINCT owner_id FROM panel_setups");

            migrationBuilder.CreateIndex(
                name: "IX_panel_setups_owner_id",
                table: "panel_setups",
                column: "owner_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "mutation_receipts");

            migrationBuilder.DropTable(
                name: "panel_tombstones");

            migrationBuilder.DropTable(
                name: "workspace_initializations");

            migrationBuilder.DropIndex(
                name: "IX_panel_setups_owner_id",
                table: "panel_setups");

            migrationBuilder.DropColumn(
                name: "revision",
                table: "panel_setups");

            migrationBuilder.CreateIndex(
                name: "IX_panel_setups_owner_id",
                table: "panel_setups",
                column: "owner_id",
                unique: true);
        }
    }
}
