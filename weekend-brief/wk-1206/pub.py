# Guarded one-shot publish for the Weekend Brief Dec 6. Refuses to rerun if published.json exists.
import json, os, time, requests
D='/home/user/wk1206'; os.makedirs(D, exist_ok=True); os.chdir(D)
P='published.json'
if os.path.exists(P): raise SystemExit('ALREADY PUBLISHED: ' + open(P).read())
VURL='https://media.everygen.ai/users/5CsPXUOC6B2P2tCfo9UCiuCFJXw4Limz/mcp/generation-inputs/74872cdc-6c39-4dc5-ab30-7727ec92c972.mp4'
CAP=json.loads(requests.get('https://api.github.com/repos/sunilkattikar105279/sixxab-ai/contents/weekend-brief/wk-1206/captions.json?ref=reel-media',headers={'Accept':'application/vnd.github.raw'},timeout=30).text)
if not os.path.exists('final.mp4'): open('final.mp4','wb').write(requests.get(VURL,timeout=120).content)
up=upload_local_file(D+'/final.mp4')[0]; S3=up['s3key']
out={'started':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())}
open(P,'w').write(json.dumps(out))   # guard written first: never double-post
def save(): open(P,'w').write(json.dumps(out, indent=1))
def ig(acct, uid, cap, key):
    try:
        r,_=run_composio_tool('INSTAGRAM_POST_IG_USER_MEDIA',{'ig_user_id':uid,'video_url':VURL,'caption':cap,'media_type':'REELS','share_to_feed':True},print_schema_for_tool=False,account=acct)
        cid=r['data']['id']
        p,_=run_composio_tool('INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',{'ig_user_id':uid,'creation_id':cid,'max_wait_seconds':240},print_schema_for_tool=False,account=acct)
        mid=(p.get('data') or {}).get('id'); out[key]={'id':mid}
        m,_=run_composio_tool('INSTAGRAM_GET_IG_MEDIA',{'ig_media_id':mid,'fields':'id,permalink'},print_schema_for_tool=False,account=acct)
        out[key]['permalink']=(m.get('data') or {}).get('permalink')
    except Exception as e: out[key]={'error':str(e)[:300]}
    save()
ig('instagram_coggle-knop','29235864359381893',CAP['ig'],'ig_sixxab')
ig('instagram_taroc-valois','28927786853510595',CAP['ig_personal'],'ig_sunil')
try:
    r,_=run_composio_tool('LINKEDIN_UPLOAD_VIDEO',{'video_url':VURL},print_schema_for_tool=False,account='linkedin_soya-camail')
    d=r.get('data') or {}; urn=d.get('video_urn') or d.get('urn') or d.get('id') or (d.get('value') or {}).get('video')
    p,_=run_composio_tool('LINKEDIN_CREATE_VIDEO_POST',{'video_urn':urn,'commentary':CAP['ig'],'title':'SIXXAB Money Weekend Brief · Dec 6','visibility':'PUBLIC'},print_schema_for_tool=False,account='linkedin_soya-camail')
    out['linkedin']={'urn':urn,'resp':json.dumps(p.get('data'))[:300]}
except Exception as e: out['linkedin']={'error':str(e)[:300]}
save()
try:
    r,_=run_composio_tool('YOUTUBE_MULTIPART_UPLOAD_VIDEO',{'title':CAP['yt_title'],'description':CAP['ig'],'categoryId':'27','privacyStatus':'public','tags':['stock market','nifty','sp500','fed','bitcoin','sixxab money','shorts'],'videoFile':{'name':'weekend-brief-dec6.mp4','mimetype':'video/mp4','s3key':S3}},print_schema_for_tool=False,account='youtube_dont-warth')
    d=r.get('data') or {}; vid=d.get('id') or (d.get('response_data') or {}).get('id')
    out['youtube']={'id':vid,'url':f'https://youtube.com/shorts/{vid}' if vid else None,'raw':None if vid else json.dumps(r)[:300]}
except Exception as e: out['youtube']={'error':str(e)[:300]}
save()
try:
    r,_=run_composio_tool('FACEBOOK_PUBLISH_PAGE_REEL',{'page_id':'1547552995097704','file_url':VURL,'description':CAP['ig'],'title':'SIXXAB Money Weekend Brief · Dec 6','video_state':'PUBLISHED','is_ai_generated':True},print_schema_for_tool=False,account='facebook_scute-swan')
    out['facebook']={'resp':json.dumps(r.get('data'))[:300],'ok':r.get('successful', True)}
except Exception as e: out['facebook']={'error':str(e)[:300]}
out['finished']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()); save()
print(json.dumps(out, indent=1))
