"""TACTICLY: which players mattered most to their own teams.

Run with:  streamlit run app.py

Layout
  app.py               navigation and sidebar (this file)
  views/               one file per page
  tacticly/engine.py   scoring (identical to the original web prototype; see tests/test_engine.py)
  tacticly/model.py    evidence, classification, explanations, presets
  tacticly/data.py     loading and validating the dataset
  tacticly/state.py    session state and cached scoring
  tacticly/charts.py   Plotly figures
  tacticly/ui.py       shared page pieces
  tacticly/fanzone.py  games and saved progress
"""
from pathlib import Path

import streamlit as st

from tacticly import state
from tacticly.model import BRAND, FEATURES
from tacticly.ui import lens_of_model

ROOT = Path(__file__).parent
st.set_page_config(page_title=BRAND, page_icon=str(ROOT / "static" / "icon.svg"), layout="wide")
state.init()
st.logo(str(ROOT / "static" / "logo.svg"), size="large", icon_image=str(ROOT / "static" / "icon.svg"))

pages = [
    st.Page("views/final_six.py", title="Final Six", icon=":material/stadium:", default=True),
    st.Page("views/rankings.py", title="Rankings", icon=":material/leaderboard:"),
    st.Page("views/discovery.py", title="Discovery", icon=":material/travel_explore:"),
    st.Page("views/compare.py", title="Compare", icon=":material/compare_arrows:"),
    st.Page("views/clubs.py", title="Clubs", icon=":material/shield:"),
    st.Page("views/lab.py", title="Model lab", icon=":material/tune:"),
    st.Page("views/method.py", title="Method", icon=":material/menu_book:"),
    st.Page("views/player.py", title="Player", icon=":material/person:", visibility="hidden"),
]
if FEATURES["fanZone"]:
    pages.append(st.Page("views/fan_zone.py", title="Fan Zone", icon=":material/sports_soccer:"))
page = st.navigation(pages, position="top")

with st.sidebar:
    ds = state.dataset()
    st.markdown(f"**Data:** {ds['meta'].get('label', '')}")
    st.caption(f"Source: {state.source_path()}  ·  data tier {state.tier()}")
    st.markdown(f"**Model:** {lens_of_model()}")
    if state.is_custom():
        st.caption("Changed in the Model lab. Every page uses these settings.")
        if st.button("Restore the default model", icon=":material/restart_alt:"):
            state.reset_model()
            st.rerun()
    st.caption("Light or dark: open the menu at the top right, then Settings.")
    st.divider()
    st.caption(f"{BRAND} prototype for the KoraStats × Koratech Football Intelligence Hackathon. "
               "Estimates are associations, not proof of cause.")

page.run()
