"""Minimal error telemetry. No case payload, request body, user identity or local values leave the app."""
from app.core.config import get_settings


def scrub(event,hint=None):
    request=event.get('request') or {}
    event['request']={k:v for k,v in request.items() if k in {'method'}}
    for key in ('user','breadcrumbs','extra','contexts','transaction','logentry','message','spans'):event.pop(key,None)
    for value in (event.get('exception') or {}).get('values',[]):
        value['value']='Error details withheld'
        for frame in value.get('stacktrace',{}).get('frames',[]):
            frame.pop('vars',None);frame.pop('pre_context',None);frame.pop('post_context',None);frame.pop('context_line',None)
            if 'filename' in frame:frame['filename']=frame['filename'].replace('\\','/').rsplit('/',1)[-1]
            frame.pop('abs_path',None)
    return {key:event[key] for key in ('event_id','timestamp','level','platform','exception') if key in event}

def start(component):
    settings=get_settings()
    if not settings.sentry_dsn:return
    import sentry_sdk
    sentry_sdk.init(dsn=settings.sentry_dsn,environment=settings.environment,send_default_pii=False,include_local_variables=False,before_send=scrub,before_send_transaction=lambda event,hint:None,traces_sample_rate=0,profiles_sample_rate=0,max_request_body_size='never')
    sentry_sdk.set_tag('component',component)

def validate_production(settings):
    if settings.environment!='production':return
    weak={'change-me','changeme','secret','lexscribe-dev','test-secret-at-least-32-bytes-long!!'}
    if len(settings.jwt_secret)<32 or settings.jwt_secret.lower() in weak or len(set(settings.jwt_secret))<12:raise RuntimeError('Production needs a strong JWT_SECRET')
    if len(settings.otp_pepper)<32 or settings.otp_pepper.lower() in weak:raise RuntimeError('Production needs a separate strong OTP_PEPPER')
    if settings.otp_pepper==settings.jwt_secret:raise RuntimeError('Use separate session and verification secrets')
    if not settings.login_mfa_required:raise RuntimeError('Staff multi-factor sign-in must remain enabled in production')
    if not settings.app_base_url.startswith('https://'):raise RuntimeError('Production requires an HTTPS application URL')
