#!/usr/bin/env python3
"""Helper untuk mengedit Tracker Aktivitas (xlsx) tanpa merusak rumus/grafik.

Perintah:
  info                         ringkasan isi file (baris terakhir, tanggal terakhir)
  add-activity                 tambah 1 baris kegiatan ke sheet Log
  sync-prs --since YYYY-MM-DD  tarik review PR dari GitHub (gh) lalu catat ke Detail PR + Log
Opsi umum: --file path.xlsx (default: satu-satunya *.xlsx di folder kerja), --dry-run
"""
import argparse, glob, json, os, shutil, subprocess, sys, datetime as dt
import openpyxl

LOG_FIRST, LOG_LAST = 2, 500
DET_FIRST, DET_LAST = 5, 504
LOG_IN = range(1, 11)   # A..J = kolom input Log (K..O otomatis, jangan disentuh)
DET_IN = range(1, 11)   # A..J = kolom input Detail PR (K..N otomatis)

F_D = ('=IF(AND($C{r}="PR Review",$A{r}<>"",$B{r}<>""),"Review PR ("&COUNTIFS(\'Detail PR\'!$A$5:$A$504,$A{r},'
       '\'Detail PR\'!$B$5:$B$504,$B{r})&" PR) di "&$B{r},"")')
F_E = ('=IF(AND($C{r}="PR Review",$A{r}<>"",$B{r}<>""),IF(SUMIFS(\'Detail PR\'!$I$5:$I$504,\'Detail PR\'!$A$5:$A$504,$A{r},'
       '\'Detail PR\'!$B$5:$B$504,$B{r})=0,"",SUMIFS(\'Detail PR\'!$I$5:$I$504,\'Detail PR\'!$A$5:$A$504,$A{r},'
       '\'Detail PR\'!$B$5:$B$504,$B{r})),"")')
F_I = ('=IFERROR(HYPERLINK("#\'Detail PR\'!A"&(MATCH($A{r}&"|"&$B{r},\'Detail PR\'!$L$5:$L$504,0)+4),"Lihat detail PR"),"")')
TEMPLATES = {4: F_D, 5: F_E, 9: F_I}   # kolom D, E, I di Log


def find_file(arg):
    if arg:
        return arg
    xs = [f for f in glob.glob('*.xlsx') if not os.path.basename(f).startswith('~$')]
    if len(xs) != 1:
        sys.exit('Tentukan --file (ditemukan %d file xlsx: %s)' % (len(xs), xs))
    return xs[0]


def backup(path):
    os.makedirs('.backup', exist_ok=True)
    dst = os.path.join('.backup', dt.datetime.now().strftime('%Y%m%d-%H%M%S-') + os.path.basename(path))
    shutil.copy2(path, dst)
    return dst


def is_tpl(v):
    return isinstance(v, str) and v.startswith('=') and 'Detail PR' in v


# ---------- Log ----------
def read_log(ws):
    recs = []
    for r in range(LOG_FIRST, LOG_LAST + 1):
        if ws.cell(r, 1).value is None:
            continue
        rec = {c: ws.cell(r, c).value for c in LOG_IN}
        for c in TEMPLATES:               # formula bawaan dianggap "kosong"
            if is_tpl(rec[c]):
                rec[c] = None
        recs.append(rec)
    return recs


def write_log(ws, recs):
    recs = sorted(recs, key=lambda x: x[1])   # stabil: urutan input tetap untuk tanggal sama
    for i in range(LOG_LAST - LOG_FIRST + 1):
        r = LOG_FIRST + i
        rec = recs[i] if i < len(recs) else {c: None for c in LOG_IN}
        for c in LOG_IN:
            v = rec[c]
            if c in TEMPLATES and v is None:
                v = TEMPLATES[c].format(r=r)
            ws.cell(r, c).value = v


def ensure_log_pr_row(recs, date, project):
    for x in recs:
        if x[1] == date and x[2] == project and x[3] == 'PR Review':
            return
    recs.append({1: date, 2: project, 3: 'PR Review', 4: None, 5: None, 6: 'Done', 7: None, 8: None, 9: None, 10: None})


# ---------- Detail PR ----------
def read_det(ws):
    return [{c: ws.cell(r, c).value for c in DET_IN}
            for r in range(DET_FIRST, DET_LAST + 1) if ws.cell(r, 1).value is not None]


def write_det(ws, recs):
    first_seen = {}
    for x in recs:
        first_seen.setdefault((x[1], x[2]), len(first_seen))   # kelompokkan per tanggal+project
    recs = sorted(recs, key=lambda x: (x[1], first_seen[(x[1], x[2])]))
    for i in range(DET_LAST - DET_FIRST + 1):
        r = DET_FIRST + i
        rec = recs[i] if i < len(recs) else {c: None for c in DET_IN}
        for c in DET_IN:
            ws.cell(r, c).value = rec[c]


# ---------- GitHub ----------
def gh_json(*args):
    return json.loads(subprocess.check_output(['gh', *args], text=True))


def project_for(repo, projects):
    low = {p.lower(): p for p in projects}
    if repo.lower().startswith('wawawa'):
        return 'Wawawa'
    return low.get(repo.lower(), repo)


def fetch_prs(since, projects, until=None):
    me = subprocess.check_output(['gh', 'api', 'user', '-q', '.login'], text=True).strip()
    prs = gh_json('search', 'prs', '--reviewed-by=@me', '--updated=>=' + (since - dt.timedelta(days=1)).isoformat(),
                  '--limit', '200', '--json', 'number,title,repository,author,url')
    out = []
    for p in prs:
        o, n = p['repository']['nameWithOwner'], p['number']
        rv = [x for x in gh_json('api', 'repos/%s/pulls/%d/reviews' % (o, n), '--paginate') if x['user']['login'] == me]
        if not rv:
            continue
        wib = lambda s: dt.datetime.strptime(s, '%Y-%m-%dT%H:%M:%SZ') + dt.timedelta(hours=7)
        times = sorted(wib(x['submitted_at']) for x in rv)
        if times[-1].date() < since or (until and times[0].date() > until):
            continue
        cm = [c for c in gh_json('api', 'repos/%s/pulls/%d/comments' % (o, n), '--paginate') if c['user']['login'] == me]
        states = [x['state'] for x in sorted(rv, key=lambda x: x['submitted_at'])]
        real = [s for s in states if s != 'COMMENTED']
        last = real[-1] if real else 'COMMENTED'
        hasil = {'APPROVED': 'Approved', 'CHANGES_REQUESTED': 'Request Changes'}.get(last, 'Commented')
        ncr = states.count('CHANGES_REQUESTED')
        ke = ncr + 1 if hasil == 'Approved' else max(ncr, 1)
        out.append({'date': dt.datetime.combine(times[0].date(), dt.time()), 'project': project_for(p['repository']['name'], projects),
                    'title': p['title'], 'author': p['author']['login'], 'url': p['url'],
                    'hasil': hasil, 'ke': ke, 'komentar': len(cm)})
    return out


# ---------- commands ----------
def cmd_info(wb, a):
    log, det = read_log(wb['Log']), read_det(wb['Detail PR'])
    print('Log: %d baris, terakhir %s' % (len(log), max(x[1] for x in log).date() if log else '-'))
    print('Detail PR: %d baris, terakhir %s' % (len(det), max(x[1] for x in det).date() if det else '-'))
    print('Project (Master):', [wb['Master'].cell(r, 1).value for r in range(2, 21) if wb['Master'].cell(r, 1).value])


def check_master(wb, project):
    m = wb['Master']
    names = [m.cell(r, 1).value for r in range(2, 21)]
    if project in names:
        return
    for r in range(2, 21):
        if m.cell(r, 1).value is None:
            m.cell(r, 1).value = project
            print('! Project baru ditambah ke Master: %s (sheet ringkasan belum otomatis memuatnya)' % project)
            return
    sys.exit('Master penuh (maks 19 project)')


def cmd_add_activity(wb, a):
    ws = wb['Log']
    check_master(wb, a.project)
    recs = read_log(ws)
    recs.append({1: dt.datetime.strptime(a.date, '%Y-%m-%d'), 2: a.project, 3: a.category, 4: a.text,
                 5: a.minutes, 6: a.status, 7: a.priority, 8: dt.datetime.strptime(a.deadline, '%Y-%m-%d') if a.deadline else None,
                 9: a.link, 10: a.note})
    write_log(ws, recs)
    print('Ditambah: %s | %s | %s | %s' % (a.date, a.project, a.category, a.text))


def cmd_sync_prs(wb, a):
    since = dt.datetime.strptime(a.since, '%Y-%m-%d').date()
    projects = [wb['Master'].cell(r, 1).value for r in range(2, 21) if wb['Master'].cell(r, 1).value]
    until = dt.datetime.strptime(a.until, '%Y-%m-%d').date() if a.until else None
    found = fetch_prs(since, projects, until)
    det, log = read_det(wb['Detail PR']), read_log(wb['Log'])
    by_url = {x[5]: x for x in det}
    added = updated = 0
    for p in found:
        x = by_url.get(p['url'])
        if x:
            new = (p['hasil'], p['ke'], p['komentar'])
            if (x[6], x[7], x[8]) != new:
                x[6], x[7], x[8] = new
                updated += 1
                print('Update:', p['url'], new)
            continue
        check_master(wb, p['project'])
        det.append({1: p['date'], 2: p['project'], 3: p['title'], 4: p['author'], 5: p['url'], 6: p['hasil'],
                    7: p['ke'], 8: p['komentar'], 9: None, 10: None})
        ensure_log_pr_row(log, p['date'], p['project'])
        added += 1
        print('Baru: %s %-16s %-16s %s (ke-%d, %s)' % (p['date'].date(), p['project'], p['hasil'], p['url'], p['ke'], p['title'][:50]))
    print('Ditemukan %d PR | baru %d | diperbarui %d' % (len(found), added, updated))
    write_det(wb['Detail PR'], det)
    write_log(wb['Log'], log)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--file'); ap.add_argument('--dry-run', action='store_true')
    sub = ap.add_subparsers(dest='cmd', required=True)
    sub.add_parser('info')
    s = sub.add_parser('add-activity')
    s.add_argument('--date', required=True); s.add_argument('--project', required=True)
    s.add_argument('--category', required=True); s.add_argument('--text', required=True)
    s.add_argument('--minutes', type=int); s.add_argument('--status', default='Done')
    s.add_argument('--priority'); s.add_argument('--deadline'); s.add_argument('--link'); s.add_argument('--note')
    s = sub.add_parser('sync-prs'); s.add_argument('--since', required=True)
    s.add_argument('--until', help='abaikan PR yang review pertamanya setelah tanggal ini (YYYY-MM-DD)')
    a = ap.parse_args()
    path = find_file(a.file)
    wb = openpyxl.load_workbook(path)
    {'info': cmd_info, 'add-activity': cmd_add_activity, 'sync-prs': cmd_sync_prs}[a.cmd](wb, a)
    if a.cmd == 'info' or a.dry_run:
        return
    print('Backup:', backup(path))
    wb.save(path)
    print('Tersimpan:', path)


if __name__ == '__main__':
    main()
