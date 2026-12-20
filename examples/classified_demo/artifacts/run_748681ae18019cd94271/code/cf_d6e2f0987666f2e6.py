# 数据证据类型: synthetic
# 此代码由已校验公式生成；不是任意 Python 执行入口。
from factorlab.formula import factor, _functions, _clean

@factor(frequency='daily', formula_sha256='8015b84fce3bd029246a786695afdf7fb42380e24c6b839248baed0f029f6352')
def calc(ctx):
    panel = ctx.panel
    functions = _functions(panel)
    result = _clean(panel['book_equity'] / panel['total_assets'], panel)
    return _clean(result, panel)
