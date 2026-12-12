from app.models import DeprecationChange
from app.tasks.monitor import _change_title, _kev_signal


def test_change_titles_read_like_news():
    added = DeprecationChange(platform="openai", identifier="gpt-4o", change="added", new_value="2027-01-14")
    moved = DeprecationChange(platform="openai", identifier="gpt-4o", change="date_changed", old_value="2026-12-01", new_value="2027-01-14")
    assert _change_title(added) == "gpt-4o scheduled for shutdown on 2027-01-14"
    assert _change_title(moved) == "gpt-4o shutdown moved from 2026-12-01 to 2027-01-14"


def test_kev_signal_shape():
    s = _kev_signal({"cveID": "CVE-2026-1", "vulnerabilityName": "X RCE", "vendorProject": "X", "product": "Y",
                     "knownRansomwareCampaignUse": "Known"}, "2026-12-11")
    assert s["type"] == "exploited" and s["ransomware"] and s["url"].endswith("CVE-2026-1")
