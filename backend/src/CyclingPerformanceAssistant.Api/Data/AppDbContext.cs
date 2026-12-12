using Microsoft.EntityFrameworkCore;

namespace CyclingPerformanceAssistant.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<PanelSetup> PanelSetups => Set<PanelSetup>();
    public DbSet<WorkspaceInitialization> WorkspaceInitializations => Set<WorkspaceInitialization>();
    public DbSet<PanelTombstone> PanelTombstones => Set<PanelTombstone>();
    public DbSet<MutationReceipt> MutationReceipts => Set<MutationReceipt>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var setup = modelBuilder.Entity<PanelSetup>();
        setup.ToTable("panel_setups", table =>
        {
            table.HasCheckConstraint("ck_panel_position", "x_px >= 0 AND y_px >= 0");
            table.HasCheckConstraint("ck_panel_size", "width_px >= 200 AND height_px >= 200");
            table.HasCheckConstraint("ck_panel_source", "source_handle_id IS NULL OR source_file_name IS NOT NULL");
        });
        setup.HasKey(panel => panel.Id);
        setup.Property(panel => panel.Id).HasColumnName("id").ValueGeneratedNever();
        setup.Property(panel => panel.OwnerId).HasColumnName("owner_id").IsRequired();
        setup.HasIndex(panel => panel.OwnerId);
        setup.Property(panel => panel.Revision).HasColumnName("revision");
        setup.Property(panel => panel.Title).HasColumnName("title").HasMaxLength(200).IsRequired();
        setup.Property(panel => panel.XPx).HasColumnName("x_px");
        setup.Property(panel => panel.YPx).HasColumnName("y_px");
        setup.Property(panel => panel.WidthPx).HasColumnName("width_px");
        setup.Property(panel => panel.HeightPx).HasColumnName("height_px");
        setup.Property(panel => panel.HorizontalDataField).HasColumnName("horizontal_data_field");
        setup.Property(panel => panel.VerticalDataField).HasColumnName("vertical_data_field");
        setup.Property(panel => panel.SourceHandleId).HasColumnName("source_handle_id");
        setup.Property(panel => panel.SourceFileName).HasColumnName("source_file_name");

        var initialization = modelBuilder.Entity<WorkspaceInitialization>();
        initialization.ToTable("workspace_initializations");
        initialization.HasKey(marker => marker.OwnerId);
        initialization.Property(marker => marker.OwnerId).HasColumnName("owner_id");

        var tombstone = modelBuilder.Entity<PanelTombstone>();
        tombstone.ToTable("panel_tombstones");
        tombstone.HasKey(marker => marker.PanelId);
        tombstone.Property(marker => marker.PanelId).HasColumnName("panel_id").ValueGeneratedNever();
        tombstone.Property(marker => marker.OwnerId).HasColumnName("owner_id").IsRequired();

        var receipt = modelBuilder.Entity<MutationReceipt>();
        receipt.ToTable("mutation_receipts");
        receipt.HasKey(item => item.OperationId);
        receipt.Property(item => item.OperationId).HasColumnName("operation_id").ValueGeneratedNever();
        receipt.Property(item => item.PanelId).HasColumnName("panel_id");
        receipt.Property(item => item.Method).HasColumnName("method").IsRequired();
        receipt.Property(item => item.RequestFingerprint).HasColumnName("request_fingerprint").IsRequired();
        receipt.Property(item => item.StatusCode).HasColumnName("status_code");
        receipt.Property(item => item.ResultRevision).HasColumnName("result_revision");
    }
}
