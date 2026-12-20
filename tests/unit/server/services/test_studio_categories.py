from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import TypeAdapter, ValidationError

from server.services.studio_categories import Area, Categories, Category, location, read, save


def group(name="Summer", items=(), key="a"):
    return Category(id=key * 32, name=name, items=list(items))


def test_category_isolation_and_order(tmp_path):
    manager = SimpleNamespace(layout=SimpleNamespace(user_memory_dir=lambda user: tmp_path / user / "memory"))
    areas = ["work", "character", "product", "scene", "prop", "audio", "video", "image"]
    adapter = TypeAdapter(Area)
    with pytest.raises(ValidationError):
        adapter.validate_python("../work")
    for area in areas:
        path = location(manager, "one", adapter.validate_python(area))
        assert not read(path).groups
        original = save(path, Categories(groups=[group(items=["item", "item"]), group("Series", ["item"], "b")]))
        assert original.groups[0].items == ["item"]
        assert read(path) == original
        assert not read(location(manager, "two", area)).groups
        original.groups.reverse()
        original.groups[0].name = "New title"
        assert save(path, original).groups[0].id == "b" * 32
        next_value = read(path)
        next_value.groups.pop()
        assert save(path, next_value).groups == [group("New title", ["item"], "b")]


def test_conflicts_and_invalid_names_preserve_existing_categories(tmp_path):
    path = tmp_path / "work.json"
    value = save(path, Categories(groups=[group()]))
    for attempt in [
        Categories(revision=0),
        Categories(revision=1, groups=[group(), group(" ＳUMMER ", key="b")]),
        Categories(revision=1, groups=[group(), group("New")]),
        Categories(revision=1, groups=[group(" ")]),
    ]:
        with pytest.raises(HTTPException):
            save(path, attempt)
        assert read(path) == value


def test_nested_categories_preserve_flat_data_and_scope_names_to_siblings(tmp_path):
    path = tmp_path / "work.json"
    root = group()
    data = save(path, Categories(groups=[root]))
    assert "parent" not in read(path).groups[0].model_dump()
    child = group(key="b")
    child.parent = root.id
    leaf = group(items=["one"], key="c")
    leaf.parent = child.id
    data.groups = [leaf, child, root]
    saved = save(path, data)
    assert read(path) == saved
    other = group("Ｓummer", key="d")
    other.parent = root.id
    data = read(path)
    data.groups.append(other)
    with pytest.raises(HTTPException) as exc:
        save(path, data)
    assert exc.value.status_code == 409
    assert read(path) == saved


@pytest.mark.parametrize("parent_id", ["a", "c", "d"])
def test_reject_dangling_and_cyclic_parents(tmp_path, parent_id):
    path = tmp_path / "work.json"
    root, child, leaf = group(), group("Child", key="b"), group("Leaf", key="c")
    child.parent, leaf.parent = root.id, child.id
    saved = save(path, Categories(groups=[root, child, leaf]))
    data = read(path)
    data.groups[0].parent = parent_id * 32
    with pytest.raises(HTTPException) as exc:
        save(path, data)
    assert exc.value.status_code == 422
    assert read(path) == saved
