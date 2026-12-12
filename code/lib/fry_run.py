"""Fry Code run helpers: which packages a program needs, and when to use the real matplotlib.
The small page matplotlib (/fryplt) draws simple graphs with Korean text and no download.
Programs that need more (seaborn, subplots grids, imshow, pandas .plot, matplotlib.patches ...)
get the real matplotlib from Pyodide, and every figure is shown under the output as a picture."""
import ast
import sys
import os
import importlib
import importlib.util

SHIM = '/fryplt'
# matplotlib things the page copy does not have: any call to one of these means the real one
REAL_ONLY = {
    'imshow', 'matshow', 'pcolor', 'pcolormesh', 'contour', 'contourf', 'fill_between', 'fill_betweenx', 'fill',
    'annotate', 'text', 'errorbar', 'boxplot', 'violinplot', 'stem', 'step', 'stairs', 'stackplot', 'quiver',
    'streamplot', 'colorbar', 'twinx', 'twiny', 'add_subplot', 'subplot', 'subplot2grid', 'add_axes',
    'set_xscale', 'set_yscale', 'xscale', 'yscale', 'loglog', 'semilogx', 'semilogy', 'polar', 'hexbin',
    'add_patch', 'plot_surface', 'plot_wireframe', 'scatter3D', 'plot3D', 'set_aspect', 'invert_yaxis',
    'invert_xaxis', 'eventplot', 'specgram', 'spy', 'imsave', 'FuncAnimation', 'hist2d', 'axis', 'get_cmap',
    'rcParams', 'set_xticklabels', 'set_yticklabels', 'tick_params', 'axhspan', 'axvspan', 'hlines', 'vlines',
    'figtext', 'set_facecolor', 'spines', 'xaxis', 'yaxis',
}
_shim_names = None


def shim_names():
    """Public names of the page pyplot (top-level functions and assignments)."""
    global _shim_names
    if _shim_names is None:
        names = set()
        try:
            with open(SHIM + '/matplotlib/pyplot.py', encoding='utf-8') as f:
                tree = ast.parse(f.read())
            for n in tree.body:
                if isinstance(n, (ast.FunctionDef, ast.ClassDef)):
                    names.add(n.name)
                elif isinstance(n, ast.Assign):
                    for t in n.targets:
                        if isinstance(t, ast.Name):
                            names.add(t.id)
        except Exception:
            pass
        _shim_names = {n for n in names if not n.startswith('_')}
    return _shim_names


def _const(n, v):
    return isinstance(n, ast.Constant) and n.value == v


def need_real(src):
    """True when the program uses matplotlib (directly, through seaborn or pandas) beyond the page copy."""
    try:
        tree = ast.parse(src)
    except Exception:
        return False
    ok = shim_names()
    plt, mpl = set(), set()   # names bound to matplotlib.pyplot / to the matplotlib package
    uses_mpl = pandas = False
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                top = a.name.split('.')[0]
                if top in ('seaborn', 'mpl_toolkits', 'pylab', 'plotnine'):
                    return True
                if top == 'pandas':
                    pandas = True
                if top != 'matplotlib':
                    continue
                uses_mpl = True
                if a.name == 'matplotlib.pyplot':
                    (plt if a.asname else mpl).add(a.asname or 'matplotlib')
                elif a.name == 'matplotlib':
                    mpl.add(a.asname or 'matplotlib')
                else:
                    return True
        elif isinstance(n, ast.ImportFrom):
            m = n.module or ''
            top = m.split('.')[0]
            if top in ('seaborn', 'mpl_toolkits', 'pylab', 'plotnine'):
                return True
            if top == 'pandas':
                pandas = True
            if top != 'matplotlib':
                continue
            uses_mpl = True
            if m == 'matplotlib':
                for a in n.names:
                    if a.name != 'pyplot':
                        return True
                    plt.add(a.asname or 'pyplot')
            elif m == 'matplotlib.pyplot':
                for a in n.names:
                    if a.name != '*' and a.name not in ok:
                        return True
            else:
                return True
    for n in ast.walk(tree):
        if isinstance(n, ast.Attribute):
            v = n.value
            on_plt = (isinstance(v, ast.Name) and v.id in plt) or (
                isinstance(v, ast.Attribute) and v.attr == 'pyplot' and isinstance(v.value, ast.Name) and v.value.id in mpl)
            if on_plt and n.attr not in ok:
                return True
            if isinstance(v, ast.Name) and v.id in mpl and n.attr != 'pyplot':
                return True
            if uses_mpl and n.attr in REAL_ONLY:
                return True
            if pandas and not on_plt and n.attr in ('plot', 'hist', 'boxplot'):
                return True
        if uses_mpl and isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == 'subplots':
            if any(not _const(a, 1) for a in n.args[:2]) or any(
                    k.arg in ('nrows', 'ncols') and not _const(k.value, 1) for k in n.keywords):
                return True
    return False


def use(real):
    """Put the page copy or the real matplotlib on the import path for this run."""
    if real:
        while SHIM in sys.path:
            sys.path.remove(SHIM)
    elif SHIM not in sys.path:
        sys.path.insert(0, SHIM)
    for k in [k for k in list(sys.modules) if k == 'matplotlib' or k.startswith('matplotlib.')]:
        f = getattr(sys.modules[k], '__file__', None) or ''
        if not real or f.startswith(SHIM):   # the page copy starts fresh every run
            del sys.modules[k]
    importlib.invalidate_caches()


def missing(names):
    """Imported top-level names that cannot be found yet (not in the standard library, not loaded)."""
    importlib.invalidate_caches()
    out = []
    for n in names:
        n = str(n)
        if n in sys.modules:
            continue
        try:
            if importlib.util.find_spec(n) is None:
                out.append(n)
        except Exception:
            out.append(n)
    return out


def _one(fig):
    import io
    import base64
    import _fry
    buf = io.BytesIO()
    fig.savefig(buf, format='png', dpi=100, bbox_inches='tight')
    _fry.image('data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('ascii'))


def _show(*a, **k):
    import matplotlib.pyplot as p
    for num in p.get_fignums():
        _one(p.figure(num))
    p.close('all')


def setup_real():
    """Real matplotlib without a screen: draw with Agg, show() and leftover figures become pictures."""
    import warnings
    os.environ['MPLBACKEND'] = 'Agg'
    warnings.filterwarnings('ignore', message=r'.*Glyph .* missing.*')
    warnings.filterwarnings('ignore', message=r'.*non-interactive.*')
    warnings.filterwarnings('ignore', message=r'.*Matplotlib is building the font cache.*')
    import matplotlib
    matplotlib.use('Agg', force=True)
    import matplotlib.pyplot as p
    import matplotlib.figure as mf
    p.close('all')
    p.show = _show
    p._flush = _show
    mf.Figure.show = _fig_show


def _fig_show(self, *a, **k):
    import matplotlib.pyplot as p
    _one(self)
    p.close(self)   # shown once: not again with the leftover figures at the end
