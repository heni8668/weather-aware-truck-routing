class UpstreamError(Exception):
    """A third-party service (routing, weather) failed or rejected the request.

    The message is safe to show to the user.
    """


class NoRouteFound(Exception):
    """The routing service found no drivable route between the two points."""
