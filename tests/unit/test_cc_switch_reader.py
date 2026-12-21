import pytest
from fastapi import HTTPException

from server.services.studio_prompts import Snippet, add_snippet, list_snippets, remove_snippet


def test_personal_copies_do_not_overwrite(tmp_path):
    item = Snippet(app="Demo", name="Example", content="First")
    saved = add_snippet(tmp_path, item)
    with pytest.raises(HTTPException) as conflict:
        add_snippet(tmp_path, Snippet(app="demo", name="example", content="Second"))
    assert conflict.value.status_code == 409
    assert list_snippets(tmp_path)[0]["content"] == "First"
    remove_snippet(tmp_path, saved["id"])
    assert not list_snippets(tmp_path)
