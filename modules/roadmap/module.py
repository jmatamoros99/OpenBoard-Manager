from flask import Blueprint, render_template, redirect, url_for, request, jsonify, abort
import os

roadmap_bp = Blueprint('roadmap', __name__)

@roadmap_bp.route('/')
@roadmap_bp.route('/module.html')
def hub():
    """Global Roadmap Hub listing all boards."""
    import app
    boards = app.BoardManager.get_boards()
    return render_template('roadmap/templates/module.html', boards=boards)

@roadmap_bp.route('/board/<board_dir>')
def board_roadmap(board_dir):
    """Board-specific Roadmap Gantt and Timeline View."""
    import app
    ctx = app.get_board_context(board_dir)
    if not ctx:
        return redirect('/')
    return render_template('roadmap/templates/roadmap.html', **ctx)
