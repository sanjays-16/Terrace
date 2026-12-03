from ..config import Settings
from .base import DataProvider


def make_provider(settings: Settings) -> DataProvider:
    if settings.data_provider == "api_football":
        from .api_football import ApiFootballProvider

        return ApiFootballProvider(settings.api_football_key or "", settings.api_football_base_url)
    if settings.data_provider == "football_data_org":
        from .football_data_org import FootballDataOrgProvider

        return FootballDataOrgProvider(settings.football_data_org_key or "", settings.competitions)
    from .mock import MockProvider

    return MockProvider()