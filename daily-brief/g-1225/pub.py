# Guarded publish for the Global Brief Dec 25: ONE destination per run.
# usage inside the Composio workbench: DEST='ig_sixxab'; exec(open('pub.py').read())
# The guard lives in /mnt/files (survives sandbox resets): a destination that already has an entry is never posted again.
import json, os, time, requests
D = '/mnt/files/g1225'; os.makedirs(D, exist_ok=True)
P = D + '/published.json'
VURL = os.environ['BRIEF_VURL']  # the Viewmax-hosted final.mp4 of THIS brief
SHA = os.environ.get('BRIEF_SHA', 'reel-media')
CAP = json.loads(requests.get(f'https://raw.githubusercontent.com/sunilkattikar105279/sixxab-ai/{SHA}/daily-brief/g-1225/captions.json', timeout=30).text)
out = json.load(open(P)) if os.path.exists(P) else {}
if DEST in out: raise SystemExit(f'ALREADY DONE {DEST}: ' + json.dumps(out[DEST]))
out[DEST] = {'started': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
json.dump(out, open(P, 'w'), indent=1)   # guard written first: never double-post
def save(v): out[DEST] = v; json.dump(out, open(P, 'w'), indent=1)
def s3key():
    f = D + '/final.mp4'
    if not os.path.exists(f): open(f, 'wb').write(requests.get(VURL, timeout=180).content)
    up, err = upload_local_file(f)
    if err: raise RuntimeError(err)
    return up['s3key']
try:
    if DEST in ('ig_sixxab', 'ig_sunil'):
        acct, uid, cap = (('instagram_coggle-knop', '29235864359381893', CAP['ig']) if DEST == 'ig_sixxab'
                          else ('instagram_taroc-valois', '28927786853510595', CAP['ig_personal']))
        r, e = run_composio_tool('INSTAGRAM_POST_IG_USER_MEDIA', {'ig_user_id': uid, 'video_url': VURL, 'caption': cap, 'media_type': 'REELS', 'share_to_feed': True}, account=acct)
        cid = r['data']['id']
        p, e = run_composio_tool('INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH', {'ig_user_id': uid, 'creation_id': cid, 'max_wait_seconds': 150}, account=acct)
        mid = (p.get('data') or {}).get('id')
        m, e = run_composio_tool('INSTAGRAM_GET_IG_MEDIA', {'ig_media_id': mid, 'fields': 'id,permalink'}, account=acct)
        save({'id': mid, 'permalink': (m.get('data') or {}).get('permalink'), 'err': e})
    elif DEST == 'youtube':
        r, e = run_composio_tool('YOUTUBE_MULTIPART_UPLOAD_VIDEO', {'title': CAP['yt_title'], 'description': CAP['ig'], 'categoryId': '27', 'privacyStatus': 'public',
            'tags': ['stock market', 'nifty', 'sp500', 'nifty50', 'global markets', 'sixxab money', 'shorts'],
            'videoFile': {'name': 'global-brief-dec25.mp4', 'mimetype': 'video/mp4', 's3key': s3key()}}, account='youtube_dont-warth')
        vid = ((r or {}).get('data') or {}).get('video', {}).get('id') if isinstance(((r or {}).get('data') or {}).get('video'), dict) else None
        save({'id': vid, 'url': f'https://youtube.com/shorts/{vid}' if vid else None, 'err': e, 'raw': None if vid else json.dumps(r)[:400]})
    elif DEST == 'facebook':
        r, e = run_composio_tool('FACEBOOK_PUBLISH_PAGE_REEL', {'page_id': '1547552995097704', 'video': {'name': 'global-brief-dec25.mp4', 'mimetype': 'video/mp4', 's3key': s3key()}, 'description': CAP['ig'], 'title': 'SIXXAB Money Global Brief · Dec 25', 'video_state': 'PUBLISHED'}, account='facebook_scute-swan')
        save({'resp': json.dumps((r or {}).get('data'))[:300], 'err': e})
    elif DEST == 'linkedin':
        r, e = run_composio_tool('LINKEDIN_UPLOAD_VIDEO', {'video_url': VURL}, account='linkedin_soya-camail')
        d = (r or {}).get('data') or {}
        urn = d.get('video_urn') or d.get('urn') or d.get('id')
        p, e2 = run_composio_tool('LINKEDIN_CREATE_VIDEO_POST', {'video_urn': urn, 'commentary': CAP['ig'], 'title': 'SIXXAB Money Global Brief · Dec 25', 'visibility': 'PUBLIC'}, account='linkedin_soya-camail')
        save({'urn': urn, 'post_id': ((p or {}).get('data') or {}).get('post_id'), 'err': e or e2})
    else:
        raise SystemExit('unknown DEST ' + DEST)
except Exception as ex:
    save({'error': str(ex)[:400]})
print(json.dumps(out[DEST], indent=1))
