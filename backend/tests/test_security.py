from app.core.security import hash_password, verify_password


def test_hash_password_creates_distinct_hashes_and_verifies_password():
    password = "correct horse battery staple"

    first_hash = hash_password(password)
    second_hash = hash_password(password)

    assert first_hash != password
    assert first_hash != second_hash
    assert verify_password(password, first_hash)
    assert not verify_password("incorrect password", first_hash)
