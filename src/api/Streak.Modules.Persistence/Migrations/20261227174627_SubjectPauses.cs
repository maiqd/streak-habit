using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Streak.Modules.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SubjectPauses : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SubjectPauses",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "TEXT", nullable: false),
                    SubjectId = table.Column<string>(type: "TEXT", nullable: false),
                    StartsOn = table.Column<DateOnly>(type: "TEXT", nullable: false),
                    EndsOn = table.Column<DateOnly>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SubjectPauses", x => new { x.UserId, x.SubjectId, x.StartsOn });
                    table.ForeignKey(
                        name: "FK_SubjectPauses_Subjects_UserId_SubjectId",
                        columns: x => new { x.UserId, x.SubjectId },
                        principalTable: "Subjects",
                        principalColumns: new[] { "UserId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SubjectPauses");
        }
    }
}
