using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Streak.Modules.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RefreshTokenGrace : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ParentId",
                table: "RefreshTokens",
                type: "TEXT",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_RefreshTokens_ParentId",
                table: "RefreshTokens",
                column: "ParentId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_RefreshTokens_ParentId",
                table: "RefreshTokens");

            migrationBuilder.DropColumn(
                name: "ParentId",
                table: "RefreshTokens");
        }
    }
}
