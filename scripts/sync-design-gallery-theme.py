"""Regenerates G2G's gallery/AI-panel files from LMS K-12's, re-skinned with G2G's theme tokens.

K-12 keeps explicit brand hex colours (its --primary is near-black); G2G uses semantic
tokens (primary, border, card, muted, brand-navy). Template previews are left alone.
Usage:  python scripts/sync-design-gallery-theme.py
"""
import re, pathlib
K12 = pathlib.Path('D:/lms_k12'); G2G = pathlib.Path('D:/g2gv0')
FILES = ['components/document-template/gallery/DesignTemplateGallery.tsx',
         'components/document-template/gallery/TemplateManagementTabs.tsx',
         'components/document-template/editor/AiEditPanel.tsx',
         'components/document-template/use/TemplateUse.tsx']
MAP = [
 ('from-[#071943] via-[#0b3a8f] to-[#0D6EFD]', 'from-brand-navy to-brand-navy-light'),
 ('from-[#071943] to-[#0D6EFD]', 'from-brand-navy to-primary'),
 ('hover:bg-blue-600', 'hover:bg-primary/90'), ('hover:bg-blue-50', 'hover:bg-primary/5'),
 ('focus:ring-blue-500/20', 'focus:ring-ring/20'),
 ('bg-[#0D6EFD]', 'bg-primary'), ('border-[#0D6EFD]', 'border-primary'), ('text-[#0D6EFD]', 'text-primary'),
 ('focus:border-[#0D6EFD]', 'focus:border-primary'),
 ('from-blue-50 to-blue-100', 'from-primary/10 to-primary/5'), ('from-sky-50 to-blue-100', 'from-primary/10 to-primary/5'),
 ('from-slate-100 to-blue-50', 'from-primary/10 to-primary/5'), ('from-blue-50 to-green-50', 'from-primary/10 to-primary/5'),
 ('from-emerald-50 to-green-100', 'from-emerald-500/15 to-emerald-500/5'), ('from-green-50 to-emerald-100', 'from-emerald-500/15 to-emerald-500/5'),
 ('from-lime-50 to-green-100', 'from-emerald-500/15 to-emerald-500/5'), ('from-slate-100 to-slate-200', 'from-muted to-muted/50'),
 ('text-slate-900', 'text-foreground'), ('text-slate-800', 'text-foreground'), ('text-slate-700', 'text-foreground/80'),
 ('text-slate-600', 'text-muted-foreground'), ('text-slate-500', 'text-muted-foreground'), ('text-slate-400', 'text-muted-foreground/70'),
 ('border-slate-200', 'border-border'), ('border-slate-100', 'border-border'), ('border-slate-300', 'border-border'), ('border-dashed border-border', 'border-dashed border-border'),
 ('hover:bg-slate-200', 'hover:bg-muted'), ('hover:bg-slate-100', 'hover:bg-muted'), ('hover:bg-slate-50', 'hover:bg-muted'),
 ('bg-slate-100', 'bg-muted'), ('bg-slate-50', 'bg-muted'),
 ('placeholder:text-muted-foreground/70', 'placeholder:text-muted-foreground'),
]
for rel in FILES:
    s = (K12 / rel).read_text(encoding='utf-8')
    for a, b in MAP:
        s = s.replace(a, b)
    # card surfaces, but never the template thumbnails (they keep a white sheet)
    s = s.replace('rounded-3xl border border-border bg-white', 'rounded-3xl border border-border bg-card')
    s = s.replace('overflow-hidden rounded-xl border border-border bg-white shadow-sm', 'overflow-hidden rounded-xl border border-border bg-card shadow-sm')
    s = s.replace('border-border bg-white p-1', 'border-border bg-card p-1')
    s = s.replace('border-l border-border bg-white shadow-xl', 'border-l border-border bg-card shadow-xl')
    (G2G / rel).write_text(s, encoding='utf-8', newline='\n')
print('synced', len(FILES), 'files')
