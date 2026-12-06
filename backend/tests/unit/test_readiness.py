from app.core.readiness import ReadinessRegistry


def test_empty_registry_is_ready() -> None:
    report = ReadinessRegistry().evaluate()

    assert report.is_ready
    assert report.checks == {}


def test_registry_is_not_ready_when_any_check_fails() -> None:
    registry = ReadinessRegistry()
    registry.register("database", lambda: True)
    registry.register("model", lambda: False)

    report = registry.evaluate()

    assert not report.is_ready
    assert report.checks == {"database": True, "model": False}


def test_registering_same_name_replaces_check() -> None:
    registry = ReadinessRegistry()
    registry.register("model", lambda: False)
    registry.register("model", lambda: True)

    assert registry.evaluate().is_ready
