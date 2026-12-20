# 数据证据类型: synthetic
# 此代码由已校验公式生成；不是任意 Python 执行入口。
from factorlab.formula import factor, _functions, _clean

@factor(frequency='daily', formula_sha256='c9646cd0b6b31ef1cbc33c50ae2c7e6826a7a360574186550352d383c65d0d9c')
def calc(ctx):
    panel = ctx.panel
    functions = _functions(panel)
    result = _clean(panel['volume'] / panel['open_interest'], panel)
    return _clean(result, panel)
