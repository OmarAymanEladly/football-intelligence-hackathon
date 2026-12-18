"""Application state for Streamlit: which dataset is loaded, model settings, and cached scoring.

Model settings live in st.session_state and apply to every page until restored. Scoring is cached per
(dataset version, tier, settings), so moving between pages never recalculates.
"""
from __future__ import annotations

import copy
import json
from pathlib import Path

import streamlit as st

from . import data as D
from .engine import DEFAULT_CFG, score_league, stability
from .model import DEFAULT_CLS, League


@st.cache_resource(show_spinner=False)
def _default_dataset():
    raw, path = D.load_raw()
    r = D.normalise(raw)
    if r["errors"]:
        raise ValueError(f"{path.name} was rejected: " + "; ".join(r["errors"][:5]))
    return r, str(path)


def init():
    s = st.session_state
    if "cfg" not in s:
        s.cfg = copy.deepcopy(DEFAULT_CFG)
        s.preset = "default"
        s.tier = None
        s.cls = dict(DEFAULT_CLS)
        s.cmp = []
        s.upload = None          # a dataset uploaded on the Method page, for this browser session only
        s.version = 0


def report():
    s = st.session_state
    return s.upload if s.get("upload") else _default_dataset()[0]


def source_path():
    if st.session_state.get("upload"):
        return "uploaded file"
    p = Path(_default_dataset()[1])
    return p.relative_to(D.ROOT).as_posix() if p.is_relative_to(D.ROOT) else p.name


def dataset():
    return report()["ds"]


def tier():
    t, mx = st.session_state.get("tier"), dataset()["maxTier"]
    return t if t and t >= mx else mx


def is_demo():
    return D.is_demo(dataset())


@st.cache_resource(max_entries=64, show_spinner=False)
def _score(version, tier_, cfg_json, _ds):
    return score_league(_ds, json.loads(cfg_json))


@st.cache_resource(max_entries=8, show_spinner=False)
def _view(version, tier_, _ds):
    return D.for_tier(_ds, tier_)


def score(cfg):
    v, t = st.session_state.version, tier()
    return _score(v, t, json.dumps(cfg, sort_keys=True), _view(v, t, dataset()))


def league(cfg=None, cls=None):
    """The scored league for the current (or a given) model, wrapped with the helpers in model.League."""
    s = st.session_state
    cfg = cfg or s.cfg
    return League(dataset(), score(cfg), tier(), is_demo(), cls or s.cls)


def base():
    return league(DEFAULT_CFG)


@st.cache_resource(max_entries=64, show_spinner=False)
def _stab(version, tier_, cfg_json, pos, _cohort):
    return stability(_cohort)


def stab(pos):
    s = st.session_state
    return _stab(s.version, tier(), json.dumps(s.cfg, sort_keys=True), pos, score(s.cfg)["ranks"][pos])


def is_custom():
    return json.dumps(st.session_state.cfg, sort_keys=True) != json.dumps(DEFAULT_CFG, sort_keys=True)


def set_upload(raw):
    """Validate an uploaded dataset. Returns the adapter report; installs it only when there are no errors."""
    r = D.normalise(raw)
    if not r["errors"]:
        s = st.session_state
        s.upload, s.version, s.tier, s.cmp = r, s.version + 1, None, []
    return r


def clear_upload():
    s = st.session_state
    s.upload, s.version, s.tier, s.cmp = None, s.version + 1, None, []


def reset_model():
    st.session_state.cfg = copy.deepcopy(DEFAULT_CFG)
    st.session_state.preset = "default"
