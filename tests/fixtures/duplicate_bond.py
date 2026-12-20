@factor(frequency="daily")
def calc(ctx):
    code_new = ctx.most_active_bond(year="10Y", issuer="cdb")
    code_old = ctx.most_active_bond(year="10Y", issuer="cdb")
    data = ctx.market_data(universe="bond", codes=[code_new, code_old], fields=["ytm"])
    if data.empty:
        return None
    return float(data.loc[code_new, "ytm"] - data.loc[code_old, "ytm"])
