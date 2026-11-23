namespace Planning.Core;

/// <summary>
/// Time-phased MRP in four steps:
/// 1. low-level coding (parents are planned before their children),
/// 2. weekly bucketing of independent demand,
/// 3. netting against on-hand stock and safety stock, with lot sizing,
/// 4. lead-time offsetting and BOM explosion into dependent demand.
/// </summary>
public static class MrpEngine
{
    public static MrpResult Run(MrpInput input)
    {
        if (input.HorizonWeeks <= 0)
            throw new ArgumentOutOfRangeException(nameof(input), "Horizon must be at least one week.");

        var items = input.Items.ToDictionary(i => i.Id);
        var warnings = new List<string>();
        int horizon = input.HorizonWeeks;
        DateOnly start = StartOfWeek(input.PlanningStart);

        var childrenOf = input.BomLines
            .Where(l => items.ContainsKey(l.ParentItemId) && items.ContainsKey(l.ChildItemId))
            .GroupBy(l => l.ParentItemId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var llc = ComputeLowLevelCodes(items.Keys, childrenOf);
        var gross = items.Keys.ToDictionary(id => id, _ => new decimal[horizon]);

        foreach (var d in input.Demands)
        {
            if (!items.ContainsKey(d.ItemId))
            {
                warnings.Add($"Demand '{d.Source}' refers to unknown item {d.ItemId}; skipped.");
                continue;
            }
            int week = WeekIndex(start, d.DueDate);
            if (week >= horizon)
            {
                warnings.Add($"Demand '{d.Source}' is due {d.DueDate:yyyy-MM-dd}, beyond the {horizon}-week horizon; skipped.");
                continue;
            }
            if (week < 0)
            {
                warnings.Add($"Demand '{d.Source}' was due {d.DueDate:yyyy-MM-dd}, before the plan starts; moved to week 0.");
                week = 0;
            }
            gross[d.ItemId][week] += d.Quantity;
        }

        var records = new List<MrpRecord>();
        var planned = new List<PlannedOrderProposal>();

        foreach (var item in items.Values.OrderBy(i => llc[i.Id]).ThenBy(i => i.Code, StringComparer.Ordinal))
        {
            var g = gross[item.Id];
            var projected = new decimal[horizon];
            var net = new decimal[horizon];
            var receipts = new decimal[horizon];
            var releases = new decimal[horizon];
            decimal available = item.OnHand;

            for (int w = 0; w < horizon; w++)
            {
                decimal afterDemand = available - g[w];
                if (afterDemand < item.SafetyStock)
                {
                    net[w] = item.SafetyStock - afterDemand;
                    receipts[w] = ApplyLotSize(net[w], item.LotSize);
                    afterDemand += receipts[w];

                    int releaseWeek = w - item.LeadTimeWeeks;
                    bool late = releaseWeek < 0;
                    if (late)
                    {
                        warnings.Add($"{item.Code}: order due in week {w} should have been released {-releaseWeek} week(s) ago.");
                        releaseWeek = 0;
                    }
                    releases[releaseWeek] += receipts[w];
                    planned.Add(new PlannedOrderProposal(
                        item.Id, item.Code, receipts[w], releaseWeek, w,
                        start.AddDays(7 * releaseWeek), start.AddDays(7 * w), late));
                }
                projected[w] = afterDemand;
                available = afterDemand;
            }

            // Explode this item's planned releases into its children's gross requirements.
            if (childrenOf.TryGetValue(item.Id, out var lines))
            {
                foreach (var line in lines)
                {
                    var childGross = gross[line.ChildItemId];
                    for (int w = 0; w < horizon; w++)
                        childGross[w] += releases[w] * line.QuantityPer;
                }
            }

            records.Add(new MrpRecord(item.Id, item.Code, llc[item.Id], g, projected, net, receipts, releases));
        }

        return new MrpResult(start, horizon, records, planned, warnings);
    }

    public static decimal ApplyLotSize(decimal netRequirement, decimal lotSize)
    {
        if (netRequirement <= 0) return 0;
        if (lotSize <= 0) return netRequirement; // lot-for-lot
        return Math.Ceiling(netRequirement / lotSize) * lotSize;
    }

    public static DateOnly StartOfWeek(DateOnly date)
    {
        int offset = ((int)date.DayOfWeek + 6) % 7; // Monday = 0
        return date.AddDays(-offset);
    }

    public static int WeekIndex(DateOnly planStart, DateOnly date)
    {
        int days = date.DayNumber - planStart.DayNumber;
        return (int)Math.Floor(days / 7.0);
    }

    /// <summary>Longest path from any root to each item; throws if the BOM contains a cycle.</summary>
    public static Dictionary<int, int> ComputeLowLevelCodes(
        IEnumerable<int> itemIds, IReadOnlyDictionary<int, List<MrpBomLine>> childrenOf)
    {
        var codes = itemIds.ToDictionary(id => id, _ => 0);
        var state = new Dictionary<int, int>(); // 0 = unvisited, 1 = on stack, 2 = done
        var order = new List<int>();

        void Visit(int id)
        {
            state.TryGetValue(id, out int s);
            if (s == 2) return;
            if (s == 1) throw new BomCycleException($"The bill of materials contains a cycle through item {id}.");
            state[id] = 1;
            if (childrenOf.TryGetValue(id, out var lines))
                foreach (var l in lines) Visit(l.ChildItemId);
            state[id] = 2;
            order.Add(id);
        }

        foreach (var id in codes.Keys.ToList()) Visit(id);
        order.Reverse(); // topological order: parents first

        foreach (var parent in order)
            if (childrenOf.TryGetValue(parent, out var lines))
                foreach (var l in lines)
                    codes[l.ChildItemId] = Math.Max(codes[l.ChildItemId], codes[parent] + 1);

        return codes;
    }
}
