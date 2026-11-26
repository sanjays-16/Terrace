from ..config import Settings
from .base import DataProvider


def make_provider(settings: Settings) -> DataProvider:
    if settings.data_provider == "api_football":
        from .api_football import ApiFootballProvider

        return ApiFootballProvider(settings.api_football_key or "", settings.api_football_base_url)
    from .mock import MockProvider

    return MockProvider()
