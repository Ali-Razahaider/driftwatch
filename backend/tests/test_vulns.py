from app.scanner.vulns import _ver_key


def test_version_sort_mixed():
    vs = ["1.10.0", "1.2.0", "1.2.0rc1", "2.0.0-beta", "1.2.0.post1", "0.9"]
    out = sorted(vs, key=_ver_key)
    assert out[0] == "0.9"
    assert out[-1] == "2.0.0-beta"
    assert out.index("1.2.0") < out.index("1.10.0")
