# Skeleton FreeBSD port for Nook Café.
#
# Installs the platform-neutral app (nook-cafe-<version>-unix-app.tar.gz, built by
# `npm run dist:unix` and attached to a GitHub release) and runs it on the
# electronNN port. Before use: set MASTER_SITES/WWW to the real repository,
# set MAINTAINER, pick ELECTRON_VER from the versions in devel/, and run
# `make makesum` to create distinfo.

PORTNAME=	nook-cafe
DISTVERSION=	2.0.0
CATEGORIES=	audio
MASTER_SITES=	https://github.com/NateTheSage/nook-cafe/releases/download/v${DISTVERSION}/
DISTNAME=	nook-cafe-${DISTVERSION}-unix-app

MAINTAINER=	42617513+NateTheSage@users.noreply.github.com
COMMENT=	Plays Animal Crossing hourly music on the hour
WWW=		https://github.com/NateTheSage/nook-cafe

LICENSE=	ISC

# Any Electron >= 30 works; use the newest devel/electronNN in the ports tree.
ELECTRON_VER?=	39

RUN_DEPENDS=	electron${ELECTRON_VER}:devel/electron${ELECTRON_VER}

USES=		desktop-file-utils
NO_ARCH=	yes
NO_BUILD=	yes
WRKSRC=		${WRKDIR}/${PORTNAME}-${DISTVERSION}

do-install:
	${INSTALL_SCRIPT} ${WRKSRC}/bin/nook-cafe ${STAGEDIR}${PREFIX}/bin/
	${MKDIR} ${STAGEDIR}${DATADIR}
	${INSTALL_DATA} ${WRKSRC}/share/nook-cafe/app.asar ${STAGEDIR}${DATADIR}/
	${INSTALL_DATA} ${WRKSRC}/share/applications/nook-cafe.desktop \
		${STAGEDIR}${DESKTOPDIR}/
	${MKDIR} ${STAGEDIR}${PREFIX}/share/icons/hicolor/512x512/apps
	${INSTALL_DATA} ${WRKSRC}/share/icons/hicolor/512x512/apps/nook-cafe.png \
		${STAGEDIR}${PREFIX}/share/icons/hicolor/512x512/apps/

.include <bsd.port.mk>
