# 数据证据类型: synthetic
# 此代码由已校验公式生成；不是任意 Python 执行入口。
from factorlab.formula import factor, _functions, _clean

@factor(frequency='daily', formula_sha256='848ab5094c4d71e8028bac7ff970abedf6abd2d25dedcb518dadf3e7d922d62f')
def calc(ctx):
    panel = ctx.panel
    functions = _functions(panel)
    pct_change = functions['pct_change']
    rolling_std = functions['rolling_std']
    result = _clean(rolling_std(_clean(pct_change(panel['close'], 1), panel), 20), panel)
    return _clean(result, panel)
