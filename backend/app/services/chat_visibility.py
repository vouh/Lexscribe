"""Per-user, per-dashboard deletion; never removes the other party's messages."""

from sqlalchemy import select

from app.models.support import SupportMessage, SupportMessageHidden


def visible(user_id, context):
    return ~select(SupportMessageHidden.message_id).where(
        SupportMessageHidden.message_id == SupportMessage.id,
        SupportMessageHidden.user_id == user_id,
        SupportMessageHidden.context == context,
    ).exists()


def hide(db, messages, user_id, context):
    count = 0
    for message in messages:
        if db.get(SupportMessageHidden, (message.id, user_id, context)) is None:
            db.add(SupportMessageHidden(message_id=message.id, user_id=user_id, context=context))
            count += 1
    return count
