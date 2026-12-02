"""Test configuration.

The GenVM version is pinned to a release that is already in the local cache.
Without this, every test session asks GitHub for the latest release first:
that call is slow, it fails whenever the network is flaky, and a
half-finished download makes the whole suite fail for a reason that has
nothing to do with the contract. Pinning it keeps the suite deterministic and
lets it run without network access.

The pin is only applied when the environment does not ask for a specific
version, so CI and a developer can both override it:

    GENVM_VERSION=v0.6.0-rc17 pytest tests/
"""

import os

try:  # pragma: no cover - only used when the test runner is installed
    from gltest.direct import sdk_loader
except Exception:  # pragma: no cover
    sdk_loader = None


def _usable_cached_version():
    """The newest cached release that is known to be complete.

    A release counts as usable when its runner tree has already been
    extracted: a bundle that was only half downloaded is in the cache too,
    and unpacking it fails in a way that has nothing to do with the contract.
    """
    if sdk_loader is None:
        return None
    try:
        versions = sdk_loader.list_cached_versions()
    except Exception:
        return None
    for version in versions:
        tree = sdk_loader.TREE_CACHE_DIR / version
        if tree.is_dir() and any(tree.iterdir()):
            return version
    return versions[0] if versions else None


if "GENVM_VERSION" not in os.environ:
    pinned = _usable_cached_version()
    if pinned:
        os.environ["GENVM_VERSION"] = pinned
