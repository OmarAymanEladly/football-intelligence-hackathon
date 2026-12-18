"""first tables

Revision ID: 0001
Revises: 
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = '0001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('datasets',
    sa.Column('id', sa.BigInteger(), sa.Identity(always=True), nullable=False),
    sa.Column('loaded_at', postgresql.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('checksum', sa.Text(), nullable=False),
    sa.Column('extra', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_table('teams',
    sa.Column('dataset_id', sa.BigInteger(), nullable=False),
    sa.Column('id', sa.Text(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('name', sa.Text(), nullable=False),
    sa.Column('matches', sa.Integer(), nullable=True),
    sa.Column('minutes_available', sa.Double(), nullable=True),
    sa.Column('possession', sa.Double(), nullable=True),
    sa.Column('points', sa.Double(), nullable=True),
    sa.Column('goals_for', sa.Double(), nullable=True),
    sa.Column('goals_against', sa.Double(), nullable=True),
    sa.Column('xg_for', sa.Double(), nullable=True),
    sa.Column('xg_against', sa.Double(), nullable=True),
    sa.Column('totals', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True),
    sa.Column('extra', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
    sa.ForeignKeyConstraint(['dataset_id'], ['datasets.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('dataset_id', 'id')
    )
    op.create_table('matches',
    sa.Column('dataset_id', sa.BigInteger(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('id', sa.Text(), nullable=True),
    sa.Column('round', sa.Integer(), nullable=True),
    sa.Column('home_id', sa.Text(), nullable=False),
    sa.Column('away_id', sa.Text(), nullable=False),
    sa.Column('home_goals', sa.Integer(), nullable=True),
    sa.Column('away_goals', sa.Integer(), nullable=True),
    sa.Column('home_xg', sa.Double(), nullable=True),
    sa.Column('away_xg', sa.Double(), nullable=True),
    sa.Column('extra', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
    sa.ForeignKeyConstraint(['dataset_id', 'away_id'], ['teams.dataset_id', 'teams.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['dataset_id', 'home_id'], ['teams.dataset_id', 'teams.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('dataset_id', 'position')
    )
    op.create_table('players',
    sa.Column('dataset_id', sa.BigInteger(), nullable=False),
    sa.Column('id', sa.Text(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('name', sa.Text(), nullable=False),
    sa.Column('team_id', sa.Text(), nullable=False),
    sa.Column('role', sa.Text(), nullable=True),
    sa.Column('minutes', sa.Double(), nullable=True),
    sa.Column('stats', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True),
    sa.Column('participation', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True),
    sa.Column('bootstrap', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True),
    sa.Column('extra', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
    sa.ForeignKeyConstraint(['dataset_id', 'team_id'], ['teams.dataset_id', 'teams.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('dataset_id', 'id')
    )
    op.create_index('players_team', 'players', ['dataset_id', 'team_id'], unique=False)
    op.create_table('player_matches',
    sa.Column('dataset_id', sa.BigInteger(), nullable=False),
    sa.Column('player_id', sa.Text(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('match_position', sa.Integer(), nullable=False),
    sa.Column('minutes', sa.Double(), nullable=True),
    sa.Column('match_index', sa.Double(), nullable=True),
    sa.Column('goals', sa.Double(), nullable=True),
    sa.Column('assists', sa.Double(), nullable=True),
    sa.ForeignKeyConstraint(['dataset_id', 'match_position'], ['matches.dataset_id', 'matches.position'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['dataset_id', 'player_id'], ['players.dataset_id', 'players.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('dataset_id', 'player_id', 'position')
    )
    op.create_index('player_matches_match', 'player_matches', ['dataset_id', 'match_position'], unique=False)
    op.create_table('shots',
    sa.Column('dataset_id', sa.BigInteger(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('player_id', sa.Text(), nullable=False),
    sa.Column('match_position', sa.Integer(), nullable=False),
    sa.Column('minute', sa.Double(), nullable=True),
    sa.Column('x', sa.Double(), nullable=True),
    sa.Column('y', sa.Double(), nullable=True),
    sa.Column('xg', sa.Double(), nullable=True),
    sa.Column('outcome', sa.Double(), nullable=True),
    sa.ForeignKeyConstraint(['dataset_id', 'match_position'], ['matches.dataset_id', 'matches.position'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['dataset_id', 'player_id'], ['players.dataset_id', 'players.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('dataset_id', 'position')
    )
    op.create_index('shots_match', 'shots', ['dataset_id', 'match_position'], unique=False)


def downgrade() -> None:
    op.drop_index('shots_match', table_name='shots')
    op.drop_table('shots')
    op.drop_index('player_matches_match', table_name='player_matches')
    op.drop_table('player_matches')
    op.drop_index('players_team', table_name='players')
    op.drop_table('players')
    op.drop_table('matches')
    op.drop_table('teams')
    op.drop_table('datasets')
