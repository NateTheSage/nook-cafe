# Skeleton FreeBSD port for Nook Desktop.
#
# Installs the platform-neutral app (Nook-<version>-unix-app.tar.gz, built by
# `npm run dist:unix` and attached to a GitHub release) and runs it on the
# electronNN port. Before use: set MASTER_SITES/WWW to the real repository,
# set MAINTAINER, pick ELECTRON_VER from the versions in devel/, and run
# `make makesum` to create distinfo.

PORTNAME=	nook-desktop
DISTVERSION=	1.1.0
CATEGORIES=	audio
MASTER_SITES=	https://github.com/OpenSauce04/nook-desktop/releases/download/v${DISTVERSION}/
DISTNAME=	Nook-${DISTVERSION}-unix-app

MAINTAINER=	maintainer@example.invalid
COMMENT=	Plays Animal Crossing hourly music on the hour
WWW=		https://github.com/OpenSauce04/nook-desktop

LICENSE=	ISC

# Any Electron >= 30 works; use the newest devel/electronNN in the ports tree.
ELECTRON_VER?=	39

RUN_DEPENDS=	electron${ELECTRON_VER}:devel/electron${ELECTRON_VER}

USES=		desktop-file-utils
NO_ARCH=	yes
NO_BUILD=	yes
WRKSRC=		${WRKDIR}/${PORTNAME}-${DISTVERSION}

do-install:
	${INSTALL_SCRIPT} ${WRKSRC}/bin/nook-desktop ${STAGEDIR}${PREFIX}/bin/
	${MKDIR} ${STAGEDIR}${DATADIR}
	${INSTALL_DATA} ${WRKSRC}/share/nook-desktop/app.asar ${STAGEDIR}${DATADIR}/
	${INSTALL_DATA} ${WRKSRC}/share/applications/nook-desktop.desktop \
		${STAGEDIR}${DESKTOPDIR}/
	${MKDIR} ${STAGEDIR}${PREFIX}/share/icons/hicolor/512x512/apps
	${INSTALL_DATA} ${WRKSRC}/share/icons/hicolor/512x512/apps/nook-desktop.png \
		${STAGEDIR}${PREFIX}/share/icons/hicolor/512x512/apps/

.include <bsd.port.mk>
