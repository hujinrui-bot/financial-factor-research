# 数据证据类型: synthetic
# 此代码由已校验公式生成；不是任意 Python 执行入口。
from factorlab.formula import factor, _functions, _clean

@factor(frequency='daily', formula_sha256='adf1dc260c14ef615beaf3d334ceb3768d28c96c4f2c4fd68e930f7e8ce62b63')
def calc(ctx):
    panel = ctx.panel
    functions = _functions(panel)
    pct_change = functions['pct_change']
    result = _clean(pct_change(panel['close'], 20), panel)
    return _clean(result, panel)
