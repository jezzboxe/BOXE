import os,re,shutil
# Builds the practice copy for GitHub Pages (branch phone-test) from dist/.
# Usage: node build.mjs && python3 tools/phone-test.py OUTPUT_FOLDER   then commit that folder's contents to phone-test.
import sys
S=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','dist');D=os.path.abspath(sys.argv[1])
if os.path.exists(D):
    for f in os.listdir(D):
        if f!='.git':
            p=os.path.join(D,f);shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
shutil.copytree(S,D,dirs_exist_ok=True)
tops='|'.join(sorted((re.escape(x) for x in os.listdir(S)),key=len,reverse=True))
BAN='''<meta name="robots" content="noindex,nofollow"><script>/* Test copy: nothing here reaches BOXE. */(function(){var f=window.fetch;window.fetch=function(u,o){u=String(u&&u.url||u);if(u.indexOf('/api/')===0){var b=u.indexOf('uploadPhoto')>0?{success:true,photo:{id:'test',name:'test.jpg',webViewLink:'https://drive.google.com/file/d/test/view'}}:{success:true,posts:[]};return Promise.resolve(new Response(JSON.stringify(b),{status:u.indexOf('penny')>0?404:200,headers:{'Content-Type':'application/json'}}))}return f.apply(this,arguments)}})()</script>'''
BAR='<div style="background:#1F241C;color:#F2EDE0;font:16px/1.4 Arial,sans-serif;padding:10px 16px;text-align:center">Practice copy. Nothing you send here reaches us. <a href="https://boxegardensllc.com/" style="color:#F2EDE0;text-decoration:underline">Go to the real site</a></div>'
left=[]
for r,_,fs in os.walk(D):
    if '.git' in r.split(os.sep):continue
    for n in fs:
        if not n.endswith(('.html','.js','.css')) or 'vendor' in r:continue
        p=os.path.join(r,n);s=open(p).read()
        s=re.sub(r'(["\'(,]\s?|=|\s)/(?=(?:'+tops+r')(?:[/"\'#?)\s]|$))',r'\1',s)
        if n=='site.js':s,k=re.subn(r"(GOATCOUNTER\s*=\s*)(['\"]).*?\2",r"\1''",s);assert k==1,'visitor stats switch not found'
        if n.endswith('.html'):
            s=s.replace('href="/"','href="index.html"').replace('href="/#','href="index.html#').replace('href="/privacy"','href="privacy.html"').replace('href="/blog','href="https://boxegardensllc.com/blog')
            s=re.sub(r'(<head[^>]*>)',lambda m:m[1]+BAN,s,count=1);s=re.sub(r'(<body[^>]*>)',lambda m:m[1]+BAR,s,count=1)
            left+=[(n,x) for x in re.findall(r'(?:href|src)="(/[^/"][^"]*)"',s)]
        open(p,'w').write(s)
open(D+'/robots.txt','w').write('User-agent: *\nDisallow: /\n');open(D+'/.nojekyll','w').write('')
for x in ('sitemap.xml','CNAME'):
    if os.path.exists(D+'/'+x):os.remove(D+'/'+x)
print('left',sorted(set(left))[:20])
