# 数据证据类型: synthetic
# 此代码由已校验公式生成；不是任意 Python 执行入口。
from factorlab.formula import factor, _functions, _clean

@factor(frequency='daily', formula_sha256='b04b88d02044e80d5f571fca2b17fdf258ee86afe2cdc45be193c3783f5b083a')
def calc(ctx):
    panel = ctx.panel
    functions = _functions(panel)
    result = _clean(panel['net_income'] / panel['total_assets'], panel)
    return _clean(result, panel)
