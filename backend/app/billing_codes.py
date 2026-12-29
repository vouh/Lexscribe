"""Short, readable billing references. They identify a record; they are not access tokens."""

ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


def billing_code(number: int) -> str:
    if not 0 < number < len(ALPHABET) ** 5:
        raise ValueError("The billing reference range is exhausted")
    letters = []
    for _ in range(5):
        number, remainder = divmod(number, len(ALPHABET))
        letters.append(ALPHABET[remainder])
    return "L" + "".join(reversed(letters))
