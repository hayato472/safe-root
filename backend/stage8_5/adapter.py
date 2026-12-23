"""既存の STEP 8.5 のテストとビルド向けの呼び出し口。"""
if __package__:
    from . import contract
else:
    import contract

from src.controllers import route_controller

ENDPOINT = route_controller.ENDPOINT


def create_app(folder):
    return route_controller.create_app(folder, load_catalog=lambda path: contract.load(path))
