# 数据证据类型: synthetic
# 此代码由已校验公式生成；不是任意 Python 执行入口。
from factorlab.formula import factor, _functions, _clean

@factor(frequency='daily', formula_sha256='6ae1a1e4d149af1817b7661ce60611cd5bae1cded4e131583ef3d073e1ef6a06')
def calc(ctx):
    panel = ctx.panel
    functions = _functions(panel)
    rolling_mean = functions['rolling_mean']
    result = _clean(panel['volume'] / _clean(rolling_mean(panel['volume'], 20), panel), panel)
    return _clean(result, panel)
