using Planning.Core;

namespace Planning.Core.Tests;

public class MrpEngineTests
{
    // Monday 5 January 2026
    private static readonly DateOnly Start = new(2026, 1, 5);

    private static MrpItem Item(int id, string code, int lead = 0, decimal lot = 0, decimal onHand = 0, decimal safety = 0)
        => new(id, code, lead, lot, onHand, safety);

    [Theory]
    [InlineData(0, 10, 0)]
    [InlineData(7, 0, 7)]
    [InlineData(7, 10, 10)]
    [InlineData(21, 10, 30)]
    [InlineData(20, 10, 20)]
    public void ApplyLotSize_rounds_up_to_lot_multiple(decimal net, decimal lot, decimal expected)
        => Assert.Equal(expected, MrpEngine.ApplyLotSize(net, lot));

    [Fact]
    public void StartOfWeek_returns_monday()
    {
        Assert.Equal(Start, MrpEngine.StartOfWeek(new DateOnly(2026, 1, 8)));  // Thursday
        Assert.Equal(Start, MrpEngine.StartOfWeek(new DateOnly(2026, 1, 11))); // Sunday
        Assert.Equal(Start, MrpEngine.StartOfWeek(Start));
    }

    [Fact]
    public void Nets_demand_against_on_hand_stock()
    {
        var input = new MrpInput(
            [Item(1, "BIKE", onHand: 30)],
            [],
            [new MrpDemand(1, 50, Start.AddDays(14), "SO-1")],
            Start, 4);

        var result = MrpEngine.Run(input);

        var order = Assert.Single(result.PlannedOrders);
        Assert.Equal(20, order.Quantity);
        Assert.Equal(2, order.DueWeek);
        Assert.False(order.IsLate);
    }

    [Fact]
    public void Offsets_release_by_lead_time_and_explodes_bom()
    {
        var input = new MrpInput(
            [Item(1, "BIKE", lead: 1), Item(2, "WHEEL", lead: 2, lot: 25)],
            [new MrpBomLine(1, 2, 2)],
            [new MrpDemand(1, 10, Start.AddDays(28), "SO-1")], // week 4
            Start, 6);

        var result = MrpEngine.Run(input);

        var bike = result.PlannedOrders.Single(p => p.ItemCode == "BIKE");
        Assert.Equal(10, bike.Quantity);
        Assert.Equal(3, bike.ReleaseWeek);

        // 10 bikes x 2 wheels = 20, rounded up to a lot of 25, needed in week 3, released in week 1.
        var wheel = result.PlannedOrders.Single(p => p.ItemCode == "WHEEL");
        Assert.Equal(25, wheel.Quantity);
        Assert.Equal(3, wheel.DueWeek);
        Assert.Equal(1, wheel.ReleaseWeek);
        Assert.Equal(Start.AddDays(7), wheel.ReleaseDate);
    }

    [Fact]
    public void Keeps_safety_stock()
    {
        var input = new MrpInput(
            [Item(1, "BOLT", onHand: 100, safety: 40)],
            [],
            [new MrpDemand(1, 80, Start, "SO-1")],
            Start, 2);

        var result = MrpEngine.Run(input);

        Assert.Equal(20, Assert.Single(result.PlannedOrders).Quantity);
        Assert.Equal(40, result.Records.Single().ProjectedAvailable[0]);
    }

    [Fact]
    public void Shared_component_gets_low_level_code_of_its_deepest_use()
    {
        // BIKE -> FRAME -> TUBE and BIKE -> TUBE: TUBE must be planned after FRAME.
        var input = new MrpInput(
            [Item(1, "BIKE"), Item(2, "FRAME"), Item(3, "TUBE")],
            [new MrpBomLine(1, 2, 1), new MrpBomLine(2, 3, 3), new MrpBomLine(1, 3, 1)],
            [new MrpDemand(1, 5, Start, "SO-1")],
            Start, 1);

        var result = MrpEngine.Run(input);

        Assert.Equal(2, result.Records.Single(r => r.ItemCode == "TUBE").LowLevelCode);
        // 5 bikes x 1 tube + 5 frames x 3 tubes = 20
        Assert.Equal(20, result.PlannedOrders.Single(p => p.ItemCode == "TUBE").Quantity);
    }

    [Fact]
    public void Flags_orders_that_should_already_have_been_released()
    {
        var input = new MrpInput(
            [Item(1, "MOTOR", lead: 3)],
            [],
            [new MrpDemand(1, 4, Start.AddDays(7), "SO-1")],
            Start, 4);

        var order = Assert.Single(MrpEngine.Run(input).PlannedOrders);

        Assert.True(order.IsLate);
        Assert.Equal(0, order.ReleaseWeek);
    }

    [Fact]
    public void Skips_demand_beyond_horizon_with_warning()
    {
        var input = new MrpInput(
            [Item(1, "BIKE")], [],
            [new MrpDemand(1, 5, Start.AddDays(70), "SO-9")],
            Start, 4);

        var result = MrpEngine.Run(input);

        Assert.Empty(result.PlannedOrders);
        Assert.Contains(result.Warnings, w => w.Contains("SO-9"));
    }

    [Fact]
    public void Detects_bom_cycle()
    {
        var input = new MrpInput(
            [Item(1, "A"), Item(2, "B")],
            [new MrpBomLine(1, 2, 1), new MrpBomLine(2, 1, 1)],
            [], Start, 1);

        Assert.Throws<BomCycleException>(() => MrpEngine.Run(input));
    }
}
