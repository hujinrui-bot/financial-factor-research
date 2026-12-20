# 数据证据类型: synthetic
# 此代码由已校验公式生成；不是任意 Python 执行入口。
from factorlab.formula import factor, _functions, _clean

@factor(frequency='daily', formula_sha256='a4e07d7d5f7d114bab6ed087292f0c543dc1f7bd1f2fb7f9a3aedbcd54f2d4c8')
def calc(ctx):
    panel = ctx.panel
    functions = _functions(panel)
    result = _clean(_clean(panel['net_income'] - panel['operating_cash_flow'], panel) / panel['total_assets'], panel)
    return _clean(result, panel)
