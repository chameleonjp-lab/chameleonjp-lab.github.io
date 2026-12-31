"""Compare the two public game entry pages without executing site code or starting games."""
import concurrent.futures, html.parser, http.client, json, re, ssl, time
from pathlib import Path
from urllib.parse import urljoin, urlsplit

OLD = 'chameleonjp-lab.github.io'
NEW = 'chameleonjp.com'
SCOPE = Path(__file__).with_name('targets.json')
games = json.loads(SCOPE.read_text())['games']
if not 1 <= len(games) <= 120 or len(set(games)) != len(games):
    raise ValueError('Duplicate or empty game name list')
for name in games:
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,90}', name):
        raise ValueError('Not a game slug')

class Page(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.section = ''
        self.title = self.lang = self.refresh = self.canonical = ''
        self.og = self.image = ''
        self.js, self.links, self.ext = [], [], []
    def handle_starttag(self, tag, attrs):
        attrs = {k:(v or '') for k,v in attrs}
        if tag == 'html':
            self.lang = attrs.get('lang', '')[:16]
        elif tag in ('title','script'):
            self.section = tag
            if tag == 'script' and attrs.get('src'):
                self.ext.append(attrs['src'])
        elif tag == 'link' and attrs.get('rel') == 'canonical':
            self.canonical = attrs.get('href','')
        elif tag == 'meta':
            if attrs.get('property') == 'og:url': self.og = attrs.get('content','')
            if attrs.get('property') == 'og:image': self.image = attrs.get('content','')
            if attrs.get('http-equiv','').lower() == 'refresh':
                found = re.search(r'url\s*=\s*(.*)',attrs.get('content',''),re.I)
                if found: self.refresh = found[1].strip(" '\"")
        elif tag == 'a':
            self.links.append(attrs.get('href',''))
    def handle_endtag(self, tag):
        if tag == self.section:
            self.section = ''
    def handle_data(self, data):
        if self.section == 'title': self.title += data
        if self.section == 'script': self.js.append(data)

def short_url(url):
    if not url: return ''
    parts = urlsplit(url)
    return ((parts.hostname or '') + parts.path)[:180]

def parse(body, host, name):
    page = Page()
    page.feed(body)
    js = '\n'.join(page.js)
    origin = 'https://'+host+'/'+name+'/'
    target = 'https://'+NEW+'/'+name+'/'
    navigation = re.search(r'(?<![\w.])(?:(?:window|globalThis|document)\s*\.\s*)?location\s*(?:\.\s*(?:replace|assign)\s*\(|(?:\.href)?\s*=(?!=))', js)
    external = any(re.search(r'(?:redirect|legacy-entry|migrate|forward)', x, re.I) for x in page.ext)
    kind = 'none'
    dest = ''
    if page.refresh:
        dest = urljoin(origin,page.refresh)
        kind = 'refresh'
    if navigation:
        if page.refresh: kind = 'js+refresh'
        else: kind = 'js-candidate'
        if target in js and not dest: dest = target
        if not dest:
            urls = re.findall(r'https://chameleonjp\.com/[\w-]+/', js[:1800])
            if len(set(urls)) == 1: dest = urls[0]
    elif external and not page.refresh: kind = 'external-candidate'
    if not dest and kind != 'none' and target in page.links: dest = target
    item = dict(title=' '.join(page.title.split())[:110], lang=page.lang, redirect=kind, dest=short_url(dest),
                canonical=short_url(page.canonical), og=short_url(page.og), image=short_url(page.image),
                lang_code=bool(re.search(r'lang(?:uage)?|\.search(?:\b|Params)',js,re.I)), size=len(body))
    if host == OLD:
        item['destination_matches'] = bool(dest and urlsplit(dest).scheme == 'https' and short_url(dest)==short_url(target))
    return item

context = ssl.create_default_context()
def get(host, name):
    for attempt in range(2):
        conn = http.client.HTTPSConnection(host, timeout=10, context=context)
        try:
            conn.request('GET','/'+name+'/?lang=ja',headers={'User-Agent':'ChameleonJP-Lab-EntryCheck/1.0','Accept':'text/html','Cache-Control':'no-cache'})
            response = conn.getresponse()
            status = response.status
            if status in (500,502,503,504) and not attempt: time.sleep(1); continue
            if 300 <= status < 400:
                dest = response.getheader('Location') or ''
                return dict(status=status,redirect='http',dest=short_url(dest),destination_matches=dest=='https://'+NEW+'/'+name+'/')
            if status != 200:
                page = Page()
                page.feed(response.read(65536).decode('utf-8-sig','replace'))
                return dict(status=status, title=page.title[:120], age=response.getheader('Age'), cache=response.getheader('X-Cache'))
            if response.getheader('Content-Type','').split(';')[0].lower() != 'text/html':
                return dict(status=status, error='unexpected-type')
            raw = response.read(4194305)
            if len(raw)>4194304: return dict(status=status,error='too-large')
            return dict(status=status, **parse(raw.decode('utf-8-sig','replace'),host,name))
        except (OSError,ValueError,http.client.HTTPException) as exc:
            if attempt: return dict(status=0,error=type(exc).__name__)
            time.sleep(1)
        finally:
            conn.close()

def inspect(name):
    old = get(OLD,name)
    new = get(NEW,name)
    notes = []
    if new['status'] != 200 or new.get('error') or not new.get('title'): notes.append('new-entry')
    if not old.get('destination_matches'): notes.append('old-destination-unconfirmed')
    if old.get('status')==200 and new.get('status')==200:
        if old.get('title')!=new.get('title'): notes.append('titles')
        if old.get('lang')!=new.get('lang'): notes.append('languages')
    for key in ['canonical','og','image','dest']:
        if new.get(key,'').startswith(OLD+'/'): notes.append('old-host-in-'+key)
    return dict(name=name,old=old,new=new,notes=notes)

with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    for row in pool.map(inspect,games):
        print('GAME_REPORT '+json.dumps(row,ensure_ascii=True,separators=(',',':')),flush=True)
